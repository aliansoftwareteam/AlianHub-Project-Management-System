const nodeFs = require('fs');
const path = require('path');

const KEPT = ['runId', 'sessionId', 'folder', 'restingUntil', 'restReason', 'finished', 'files'];

/* The jobs this PC has taken, so a restart carries on instead of starting over: the one at work, and in `others` those that wait. Never a pass. */
const createJobStore = ({ file, fs = nodeFs }) => {
  const read = () => {
    try {
      const { others, ...job } = JSON.parse(fs.readFileSync(file, 'utf8'));
      return { job: job.runId ? job : null, others: Array.isArray(others) ? others.filter((other) => other && other.runId) : [] };
    } catch {
      return { job: null, others: [] };
    }
  };

  const write = ({ job, others }) => {
    if (!job && !others.length) {
      try { fs.unlinkSync(file); } catch {}
      return;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ ...job, ...(others.length ? { others } : {}) }, null, 2), 'utf8');
    fs.renameSync(temp, file);
  };

  const get = () => read().job;

  const set = (patch) => {
    const { job, others } = read();
    const kept = Object.fromEntries(Object.entries({ ...job, ...patch }).filter(([key]) => KEPT.includes(key)));
    write({ job: kept, others });
    return kept;
  };

  const clear = () => write({ job: null, others: read().others });

  /* This run's own record becomes the one at work, and the record that was there waits with the others. */
  const open = (runId) => {
    const { job, others } = read();
    if (job && job.runId === runId) return job;
    const own = others.find((other) => other.runId === runId) || null;
    if (job || own) write({ job: own, others: [...others.filter((other) => other !== own), ...(job ? [job] : [])] });
    return own;
  };

  const keepOnly = (runIds) => {
    const { job, others } = read();
    const stillOpen = (record) => runIds.includes(record.runId);
    if ((!job || stillOpen(job)) && others.every(stillOpen)) return;
    write({ job: job && stillOpen(job) ? job : null, others: others.filter(stillOpen) });
  };

  return { get, set, clear, open, keepOnly };
};

module.exports = { createJobStore };
