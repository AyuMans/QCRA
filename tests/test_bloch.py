import json
import re
import unittest

from qiskit import QuantumCircuit
from qiskit.circuit import Parameter

from app import app
from bloch import bloch_history


class BlochHistoryTests(unittest.TestCase):
    def test_gate_snapshots_include_prior_gates_and_keep_qubit_order(self):
        circuit = QuantumCircuit(2)
        circuit.h(1)
        circuit.s(1)
        circuit.cx(1, 0)
        circuit.cx(1, 0)

        history = bloch_history(circuit)
        self.assertIsNone(history["error"])
        self.assertEqual(
            [step["vectors"] for step in history["steps"]],
            [
                [[0, 0, 1], [0, 0, 1]],
                [[0, 0, 1], [1, 0, 0]],
                [[0, 0, 1], [0, 1, 0]],
                [[0, 0, 0], [0, 0, 0]],
                [[0, 0, 1], [0, 1, 0]],
            ],
        )
        self.assertEqual(history["steps"][3]["qubits"], [1, 0])

    def test_measurement_uses_all_outcomes_and_reset_preserves_other_qubit(self):
        circuit = QuantumCircuit(2, 1)
        circuit.h(0)
        circuit.cx(0, 1)
        circuit.measure(0, 0)
        circuit.cx(0, 1)
        circuit.reset(0)

        history = bloch_history(circuit)
        self.assertIsNone(history["error"])
        self.assertEqual(history["steps"][4]["vectors"], [[0, 0, 0], [0, 0, 1]])
        self.assertEqual(history["steps"][5]["vectors"], [[0, 0, 1], [0, 0, 1]])

    def test_unsupported_gate_keeps_the_simulated_prefix(self):
        circuit = QuantumCircuit(1)
        circuit.x(0)
        circuit.rx(Parameter("theta"), 0)
        circuit.x(0)

        history = bloch_history(circuit)
        self.assertIn("bind the gate parameters", history["error"])
        self.assertEqual(len(history["steps"]), 2)
        self.assertEqual(history["steps"][1]["vectors"], [[0, 0, -1]])

    def test_panel_is_under_submitted_input_only_on_success(self):
        client = app.test_client()
        self.assertNotIn('id="bloch-heading"', client.get("/").text)
        invalid = client.post("/", data={"form_type": "code", "code": "pass"})
        self.assertNotIn('id="bloch-heading"', invalid.text)

        for tab, form in (
            ("builder", {"num_qubits": "1", "gate": ["x", "h"], "q1": ["0", "0"]}),
            ("code", {"code": "from qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\nqc.x(0)\nqc.h(0)"}),
        ):
            with self.subTest(tab=tab):
                page = client.post("/", data={"form_type": tab, **form})
                self.assertEqual(page.status_code, 200)
                self.assertLess(page.text.index(f'id="{tab}-form"'), page.text.index('id="bloch-heading"'))
                self.assertLess(page.text.index('id="bloch-heading"'), page.text.index('class="output-column"'))
                payload = re.search(r'id="bloch-steps">(.*?)</script>', page.text)
                steps = json.loads(payload.group(1))
                self.assertEqual(steps[1]["vectors"], [[0, 0, -1]])
                self.assertEqual(steps[2]["vectors"], [[-1, 0, 0]])


if __name__ == "__main__":
    unittest.main()
