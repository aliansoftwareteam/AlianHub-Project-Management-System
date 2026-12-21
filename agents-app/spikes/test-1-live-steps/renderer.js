const rows = document.getElementById('rows');
const now = () => performance.timeOrigin + performance.now();

window.steps.onStep((step) => {
    const tr = document.createElement('tr');
    const late = document.createElement('td');
    [step.job, step.agent, step.kind, new Date(step.receivedAt).toISOString().slice(11, 23)].forEach((value) => {
        const td = document.createElement('td');
        td.textContent = String(value);
        tr.appendChild(td);
    });
    tr.appendChild(late);
    rows.appendChild(tr);
    tr.scrollIntoView({ block: 'end' });
    // The frame callback runs just before the frame that contains the new row is painted.
    requestAnimationFrame(() => {
        const paintedAt = now();
        late.textContent = `${(paintedAt - step.receivedAt).toFixed(1)} ms`;
        window.steps.painted({ ...step, paintedAt });
    });
});
