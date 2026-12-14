(() => {
    const steps = JSON.parse(document.getElementById("bloch-steps").textContent);
    const gate = document.getElementById("bloch-gate");
    const canvas = document.getElementById("bloch-sphere");
    const context = canvas.getContext("2d");
    const rows = Array.from(document.getElementById("bloch-qubits").rows);
    const colors = [
        "#205acb", "#cc3d49", "#14865c", "#8650b3", "#b76a00",
        "#00859d", "#ab396e", "#677629", "#64432f", "#32448b",
        "#a04d2c", "#007e70", "#8c2760", "#737127", "#4d77a5",
        "#6a437b", "#357236", "#b64316", "#4d606e", "#8d5418"
    ];
    const formatPercent = new Intl.NumberFormat(undefined, {
        style: "percent",
        maximumFractionDigits: 4
    });
    const initialYaw = Math.PI / 6;
    const initialPitch = Math.PI / 6;
    const turn = 2 * Math.PI;
    const size = 320;
    const center = size / 2;
    const radius = 113;
    let yaw = initialYaw;
    let pitch = initialPitch;
    let drag;

    const buttons = rows.map((row, index) => {
        const button = row.querySelector("button");
        button.style.setProperty("--qubit-color", colors[index]);
        button.addEventListener("click", () => {
            button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") === "false"));
            drawSphere();
        });
        return button;
    });

    function circlePoints(pointAt) {
        return Array.from({length: 73}, (_, index) => {
            const angle = index * turn / 72;
            return pointAt(Math.cos(angle), Math.sin(angle));
        });
    }

    const grid = [];
    for (const latitude of [-60, -30, 0, 30, 60]) {
        const angle = latitude * Math.PI / 180;
        const width = Math.cos(angle);
        const height = Math.sin(angle);
        grid.push(circlePoints((cos, sin) => [width * cos, width * sin, height]));
    }
    for (const longitude of [0, 45, 90, 135]) {
        const angle = longitude * Math.PI / 180;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        grid.push(circlePoints((cos, sin) => [x * cos, y * cos, sin]));
    }

    function visibleVectors() {
        // Qubits with the same state share a segmented marker so every color stays visible.
        const groups = new Map();
        steps[gate.value].vectors.forEach((vector, index) => {
            if (buttons[index].getAttribute("aria-pressed") === "false") return;
            const key = vector.join(",");
            if (!groups.has(key)) groups.set(key, {vector, colors: []});
            groups.get(key).colors.push(colors[index]);
        });
        return Array.from(groups.values());
    }

    function drawSphere() {
        if (!context) return;

        const cosYaw = Math.cos(yaw);
        const sinYaw = Math.sin(yaw);
        const cosPitch = Math.cos(pitch);
        const sinPitch = Math.sin(pitch);

        function project([x, y, z]) {
            const side = x * cosYaw - y * sinYaw;
            const away = x * sinYaw + y * cosYaw;
            return {
                x: center + radius * side,
                y: center + radius * (away * sinPitch - z * cosPitch),
                depth: away * cosPitch + z * sinPitch
            };
        }

        function line(from, to) {
            context.beginPath();
            context.moveTo(from.x, from.y);
            context.lineTo(to.x, to.y);
            context.stroke();
        }

        function drawGrid(curves, front) {
            context.strokeStyle = front ? "#a0b3cc" : "#c5d2e4";
            context.lineWidth = 1;
            context.setLineDash(front ? [] : [3, 4]);
            for (const points of curves) {
                context.beginPath();
                let continuing = false;
                for (let index = 1; index < points.length; index++) {
                    const from = points[index - 1];
                    const to = points[index];
                    if ((from.depth + to.depth >= 0) !== front) {
                        continuing = false;
                        continue;
                    }
                    if (!continuing) context.moveTo(from.x, from.y);
                    context.lineTo(to.x, to.y);
                    continuing = true;
                }
                context.stroke();
            }
            context.setLineDash([]);
        }

        function drawVector({tip, colors}) {
            context.globalAlpha = tip.depth < -0.08 ? 0.8 : 1;
            const markerRadius = colors.length === 1 ? 5 : Math.min(11, 6 + colors.length / 3);
            context.strokeStyle = colors[0];
            context.lineWidth = 2.5;
            line({x: center, y: center}, tip);

            context.beginPath();
            context.arc(tip.x, tip.y, markerRadius + 1.5, 0, turn);
            context.fillStyle = "#fff";
            context.fill();
            colors.forEach((color, index) => {
                const start = -Math.PI / 2 + index * turn / colors.length;
                context.beginPath();
                context.moveTo(tip.x, tip.y);
                context.arc(tip.x, tip.y, markerRadius, start, start + turn / colors.length);
                context.closePath();
                context.fillStyle = color;
                context.fill();
            });
            context.globalAlpha = 1;
        }

        context.setTransform(canvas.width / size, 0, 0, canvas.height / size, 0, 0);
        context.clearRect(0, 0, size, size);
        context.lineCap = "round";

        const surface = context.createRadialGradient(122, 108, 9, center, center, radius);
        surface.addColorStop(0, "#fff");
        surface.addColorStop(0.64, "#f1f7fe");
        surface.addColorStop(1, "#dce8f6");
        context.beginPath();
        context.arc(center, center, radius, 0, turn);
        context.fillStyle = surface;
        context.fill();
        context.strokeStyle = "#8198b6";
        context.lineWidth = 1.5;
        context.stroke();

        const projectedGrid = grid.map(points => points.map(project));
        drawGrid(projectedGrid, false);
        drawGrid(projectedGrid, true);

        context.strokeStyle = "#7186a3";
        context.fillStyle = "#2d4462";
        context.font = "600 14px Arial, sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        for (const [axis, label, opposite] of [
            [[1, 0, 0], "X", ""],
            [[0, 1, 0], "Y", ""],
            [[0, 0, 1], "Z · |0⟩", "|1⟩"]
        ]) {
            const end = project(axis.map(value => value * 1.08));
            const start = project(axis.map(value => -value * 1.08));
            line(start, end);
            const positiveLabel = project(axis.map(value => value * 1.24));
            const negativeLabel = project(axis.map(value => -value * 1.24));
            context.fillText(label, positiveLabel.x, positiveLabel.y, 46);
            if (opposite) context.fillText(opposite, negativeLabel.x, negativeLabel.y);
        }

        visibleVectors()
            .map(group => ({tip: project(group.vector), colors: group.colors}))
            .sort((first, second) => first.tip.depth - second.tip.depth)
            .forEach(drawVector);
    }

    function updateGate() {
        steps[gate.value].vectors.forEach(([x, y, z], index) => {
            const zero = Math.max(0, Math.min(1, (1 + z) / 2));
            const cells = rows[index].cells;
            cells[1].textContent = formatPercent.format(zero);
            cells[2].textContent = formatPercent.format(1 - zero);
            cells[3].textContent = Math.hypot(x, y, z) < 1 - 1e-9 ? "Mixed" : "Pure";
            cells[3].title = [x, y, z].map((value, axis) =>
                "XYZ"[axis] + " " + Number(value.toFixed(4))
            ).join(" · ");
        });
        drawSphere();
    }

    function orbit(horizontal, vertical) {
        yaw = (yaw + horizontal) % turn;
        const limit = Math.PI / 2 - 0.12;
        pitch = Math.max(-limit, Math.min(limit, pitch + vertical));
        drawSphere();
    }

    canvas.addEventListener("pointerdown", event => {
        if (drag || event.button !== 0) return;
        drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
        canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener("pointermove", event => {
        if (event.pointerId !== drag?.id) return;
        orbit((event.clientX - drag.x) * 0.012, (event.clientY - drag.y) * 0.012);
        drag.x = event.clientX;
        drag.y = event.clientY;
    });

    canvas.addEventListener("lostpointercapture", event => {
        if (event.pointerId === drag?.id) drag = undefined;
    });

    canvas.addEventListener("keydown", event => {
        const movement = {
            ArrowLeft: [-0.16, 0],
            ArrowRight: [0.16, 0],
            ArrowUp: [0, -0.16],
            ArrowDown: [0, 0.16]
        }[event.key];
        if (!movement) return;
        event.preventDefault();
        orbit(...movement);
    });

    document.getElementById("bloch-reset-view").addEventListener("click", () => {
        yaw = initialYaw;
        pitch = initialPitch;
        drawSphere();
    });

    gate.addEventListener("change", updateGate);
    updateGate();
})();
