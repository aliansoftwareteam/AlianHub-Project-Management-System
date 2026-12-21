const nodeFs = require('fs');
const path = require('path');

const KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const SUMMARY_MAX = 50;

/*
 * This PC's own records: the app log and one small file per finished job. A job record holds ids,
 * states, times and the names of files the job made or changed; never task text, results or passes.
 */
const createRecords = ({ logsDir, jobsDir, fs = nodeFs, now = Date.now }) => {
  const write = (runId, record) => {
    const id = String(runId || '').replace(/[^\w-]/g, '_');
    if (!id) return null;
    const entry = { runId: String(runId), at: now(), ...record };
    try {
      fs.mkdirSync(jobsDir, { recursive: true });
      fs.writeFileSync(path.join(jobsDir, `${id}.json`), JSON.stringify(entry, null, 2), 'utf8');
    } catch {
      return null;
    }
    return entry;
  };

  const list = () => {
    let names = [];
    try { names = fs.readdirSync(jobsDir).filter((n) => n.endsWith('.json')); } catch { return []; }
    return names.map((name) => {
      try { return JSON.parse(fs.readFileSync(path.join(jobsDir, name), 'utf8')); } catch { return null; }
    }).filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, SUMMARY_MAX);
  };

  const filesIn = (dir) => {
    try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(dir, e.name)); } catch { return []; }
  };

  const prune = ({ keepDays = KEEP_DAYS } = {}) => {
    let removed = 0;
    for (const file of [...filesIn(logsDir), ...filesIn(jobsDir)]) {
      try {
        if (now() - fs.statSync(file).mtimeMs > keepDays * DAY_MS) {
          fs.unlinkSync(file);
          removed += 1;
        }
      } catch {}
    }
    return removed;
  };

  const deleteAll = () => {
    for (const file of [...filesIn(logsDir), ...filesIn(jobsDir)]) {
      try { fs.unlinkSync(file); } catch {}
    }
  };

  return { write, list, prune, deleteAll, logsDir, jobsDir };
};

module.exports = { KEEP_DAYS, createRecords };
