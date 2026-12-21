const nodeFs = require('fs');
const path = require('path');
const { shortName, within } = require('./folder');

const KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const STEPS_MAX = 5000;
const LIST_MAX = 50;

const fileId = (runId) => String(runId || '').replace(/[^\w-]/g, '_');

/* What the window gets of a recording: no steps and no full paths. */
const summaryOf = (rec) => (rec ? {
  runId: rec.runId, state: rec.state, agentName: rec.agentName, endedAt: rec.endedAt, startedAt: rec.startedAt,
  made: rec.made || [], changed: rec.changed || [], folderShort: rec.folder ? shortName(rec.folder) : '',
  team: rec.team ? { teamName: rec.team.teamName || null, roster: rec.team.roster || [] } : null,
  stepCount: Array.isArray(rec.steps) ? rec.steps.length : (rec.stepCount || 0),
} : null);

/*
 * A finished job's live steps, kept on this PC so it can be played again without the plan or the
 * internet. Apart from the job records (support files read those), and never a pass.
 */
const createRecordings = ({ dir, fs = nodeFs, now = Date.now }) => {
  const fileOf = (runId) => path.join(dir, `${fileId(runId)}.json`);

  const save = (runId, { team = null, steps = [], startedAt = null, state, folder = null, root = null, made = [], changed = [], agentName = null } = {}) => {
    if (!fileId(runId)) return null;
    const entry = {
      runId: String(runId), state: state || 'done', endedAt: now(), startedAt, agentName,
      team, folder, root, made: made.slice(), changed: changed.slice(), steps: steps.slice(-STEPS_MAX),
    };
    try {
      fs.mkdirSync(dir, { recursive: true });
      const temp = `${fileOf(runId)}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(entry), 'utf8');
      fs.renameSync(temp, fileOf(runId));
    } catch {
      return null;
    }
    return entry;
  };

  const get = (runId) => {
    if (!fileId(runId)) return null;
    try {
      const entry = JSON.parse(fs.readFileSync(fileOf(runId), 'utf8'));
      return entry && entry.runId === String(runId) ? entry : null;
    } catch {
      return null;
    }
  };

  const names = () => {
    try { return fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { return []; }
  };

  /* Newest first, without the steps: what the Today screen lists. */
  const list = () => names().map((name) => {
    try {
      const { steps, ...rest } = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
      return { ...rest, stepCount: Array.isArray(steps) ? steps.length : 0 };
    } catch {
      return null;
    }
  }).filter(Boolean).sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0)).slice(0, LIST_MAX);

  const prune = ({ keepDays = KEEP_DAYS } = {}) => {
    let removed = 0;
    names().forEach((name) => {
      const file = path.join(dir, name);
      try {
        if (now() - fs.statSync(file).mtimeMs > keepDays * DAY_MS) {
          fs.unlinkSync(file);
          removed += 1;
        }
      } catch {}
    });
    return removed;
  };

  const realOrNull = (p) => {
    try { return fs.realpathSync.native ? fs.realpathSync.native(p) : fs.realpathSync(p); } catch { return null; }
  };

  /* A file of the job, only inside the job's own folder of agents' files, and only one the job named. */
  const jobFile = (runId, file) => {
    const rec = get(runId);
    if (!rec || !rec.root || ![...(rec.made || []), ...(rec.changed || [])].includes(file)) return null;
    const root = realOrNull(rec.root);
    const full = root && realOrNull(path.resolve(rec.root, file));
    if (!full || !within(root, full)) return null;
    return full;
  };

  /* The job's own folder, only while it is still inside the folder of agents' files. */
  const jobFolder = (runId) => {
    const rec = get(runId);
    const root = rec && rec.root && realOrNull(rec.root);
    const folder = rec && rec.folder && realOrNull(rec.folder);
    return root && folder && within(root, folder) ? folder : null;
  };

  const deleteAll = () => names().forEach((name) => {
    try { fs.unlinkSync(path.join(dir, name)); } catch {}
  });

  return { save, get, list, prune, deleteAll, jobFile, jobFolder, dir };
};

module.exports = { KEEP_DAYS, STEPS_MAX, summaryOf, createRecordings };
