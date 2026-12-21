const nodeFs = require('fs');
const path = require('path');
const { keepCopy, COPIES_DIR } = require('../claude/fence/hook');
const { within } = require('./folder');

const KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const LIST_MAX = 500;

const copiesDir = (folder) => path.join(folder, ...COPIES_DIR);

const dayStart = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
};

/* "report (10-15-02).docx" is the second copy of "report.docx" that day. */
const originalName = (name) => name.replace(/ \(\d{2}-\d{2}-\d{2}(-\d+)?\)(?=\.[^.]*$|$)/, '');

const walk = (fs, dir, out, base = dir) => {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    if (out.length >= LIST_MAX) break;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(fs, full, out, base);
    else if (entry.isFile()) out.push(path.relative(base, full));
  }
  return out;
};

/* The copies made before agents changed files, newest first. `id` is "<day>/<path inside that day>". */
const listCopies = (folder, { fs = nodeFs } = {}) => {
  if (!folder) return [];
  const root = copiesDir(folder);
  let days = [];
  try { days = fs.readdirSync(root).filter((d) => DAY.test(d)).sort().reverse(); } catch { return []; }
  const list = [];
  for (const day of days) {
    for (const rel of walk(fs, path.join(root, day), [])) {
      let stat = null;
      try { stat = fs.statSync(path.join(root, day, rel)); } catch {}
      const original = path.join(path.dirname(rel), originalName(path.basename(rel)));
      list.push({ id: `${day}/${rel.split(path.sep).join('/')}`, day, file: original === '.' ? rel : path.normalize(original), size: stat ? stat.size : 0, at: stat ? stat.mtimeMs : dayStart(day) });
      if (list.length >= LIST_MAX) return list;
    }
  }
  return list.sort((a, b) => b.at - a.at);
};

const resolveCopy = (folder, id) => {
  if (typeof id !== 'string' || !id.includes('/')) return null;
  const [day, ...rest] = id.split('/');
  if (!DAY.test(day) || !rest.length || rest.some((s) => !s || s === '.' || s === '..')) return null;
  const root = copiesDir(folder);
  const copy = path.join(root, day, ...rest);
  if (!within(path.join(root, day), copy)) return null;
  const relative = path.join(...rest.slice(0, -1), originalName(rest[rest.length - 1]));
  const target = path.join(folder, relative);
  if (!within(folder, target) || within(root, target)) return null;
  return { copy, target, relative };
};

/* Puts a copy back. What is there now is kept as a copy first, so putting one back can be undone too. */
const restoreCopy = (chosen, id, { fs = nodeFs, now = new Date() } = {}) => {
  let folder = null;
  try { folder = chosen ? fs.realpathSync.native(chosen) : null; } catch {}
  const place = folder && resolveCopy(folder, id);
  if (!place) return { ok: false, reason: 'unknown' };
  try {
    if (!fs.statSync(place.copy).isFile()) return { ok: false, reason: 'unknown' };
  } catch {
    return { ok: false, reason: 'unknown' };
  }
  try {
    keepCopy({ tool_name: 'Write', tool_input: { file_path: place.target } }, { root: folder, copiesRoot: folder, now });
    fs.mkdirSync(path.dirname(place.target), { recursive: true });
    fs.copyFileSync(place.copy, place.target);
    return { ok: true, file: place.relative };
  } catch {
    return { ok: false, reason: 'failed' };
  }
};

/* Days older than 30 go, whole. */
const pruneCopies = (folder, { fs = nodeFs, now = Date.now(), keepDays = KEEP_DAYS } = {}) => {
  if (!folder) return 0;
  const root = copiesDir(folder);
  let removed = 0;
  let days = [];
  try { days = fs.readdirSync(root).filter((d) => DAY.test(d)); } catch { return 0; }
  for (const day of days) {
    if (now - dayStart(day) > keepDays * DAY_MS) {
      try {
        fs.rmSync(path.join(root, day), { recursive: true, force: true });
        removed += 1;
      } catch {}
    }
  }
  return removed;
};

module.exports = { KEEP_DAYS, copiesDir, listCopies, restoreCopy, pruneCopies, originalName, resolveCopy };
