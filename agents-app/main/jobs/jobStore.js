const nodeFs = require('fs');
const path = require('path');

const KEPT = ['runId', 'sessionId', 'folder', 'restingUntil', 'restReason', 'finished', 'files'];

/* The job this PC has taken, so a restart carries on instead of starting over. Never a pass. */
const createJobStore = ({ file, fs = nodeFs }) => {
  const read = () => {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return parsed && typeof parsed === 'object' && parsed.runId ? parsed : null;
    } catch {
      return null;
    }
  };

  const write = (value) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(temp, file);
  };

  const get = () => read();

  const set = (patch) => {
    const next = { ...(read() || {}), ...patch };
    const kept = Object.fromEntries(Object.entries(next).filter(([key]) => KEPT.includes(key)));
    write(kept);
    return kept;
  };

  const clear = () => {
    try { fs.unlinkSync(file); } catch {}
  };

  return { get, set, clear };
};

module.exports = { KEPT, createJobStore };
