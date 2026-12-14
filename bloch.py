"""Calculate Bloch vectors after successive instructions in a circuit."""

import numpy as np
from qiskit.circuit import Gate
from qiskit.exceptions import QiskitError
from qiskit.quantum_info import DensityMatrix, Kraus, Pauli, Statevector


MAX_QUBITS = 20
MAX_DENSITY_QUBITS = 10
MAX_STEP_QUBITS = 10
MAX_STEPS = 2_000
MAX_SIMULATION_WORK = 64_000_000
AXES = tuple(Pauli(axis) for axis in "XYZ")
MEASUREMENT = Kraus([np.diag([1, 0]), np.diag([0, 1])]).to_instruction()


def bloch_history(circuit):
    """Start in |0…0⟩ and retain each instruction's single-qubit states."""
    steps = []
    result = {"steps": steps, "error": None}
    width = circuit.num_qubits
    if not width:
        result["error"] = "Add a qubit to view its Bloch sphere."
        return result
    if width > MAX_QUBITS:
        result["error"] = f"Bloch simulation supports circuits of up to {MAX_QUBITS} qubits."
        return result

    vectors = [[0, 0, 1]] * width
    steps.append({"label": "Initial state", "qubits": [], "vectors": vectors})
    state = Statevector.from_int(0, (2,) * width)
    work = 0
    for index, item in enumerate(circuit.data, start=1):
        op = item.operation
        if op.name == "barrier":
            continue
        qubits = [circuit.find_bit(qubit).index for qubit in item.qubits]
        label = f"{index}. {op.name.upper()}"
        if qubits:
            label += " · " + ", ".join(f"q{qubit}" for qubit in qubits)

        try:
            if len(steps) > MAX_STEPS:
                raise ValueError("the gate history limit was reached")
            if op.is_parameterized():
                raise ValueError("bind the gate parameters first")
            if op.name != "measure" and (
                item.clbits or hasattr(op, "blocks") or getattr(op, "condition", None) is not None
            ):
                raise ValueError("classical control and conditioned states are unsupported")
            if op.name != "delay":
                # Non-unitary instructions can leave the state mixed, even from pure inputs.
                use_density = isinstance(state, DensityMatrix) or not isinstance(op, Gate)
                if use_density and width > MAX_DENSITY_QUBITS:
                    raise ValueError(f"mixed-state simulation supports up to {MAX_DENSITY_QUBITS} qubits")
                if len(qubits) > MAX_STEP_QUBITS:
                    raise ValueError(f"each simulated operation can act on up to {MAX_STEP_QUBITS} qubits")
                work += (4 if use_density else 2) ** width * max(1, len(qubits))
                if work > MAX_SIMULATION_WORK:
                    raise ValueError("the simulation work limit was reached")
                if use_density and isinstance(state, Statevector):
                    state = DensityMatrix(state)
                state = state.evolve(MEASUREMENT if op.name == "measure" else op, qargs=qubits)

                # A local operation leaves the marginals of untouched qubits unchanged.
                vectors = vectors.copy()
                for qubit in qubits:
                    vectors[qubit] = [
                        round(float(state.expectation_value(axis, [qubit]).real), 12)
                        for axis in AXES
                    ]
        except ValueError as exc:
            result["error"] = f"Stopped before {label} ({exc})."
            break
        except (QiskitError, TypeError, OverflowError):
            result["error"] = f"Stopped before {label}. This instruction could not be simulated."
            break

        steps.append({"label": label, "qubits": qubits, "vectors": vectors})
    return result
