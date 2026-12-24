const nodeFs = require('fs');
const path = require('path');

const KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const ENTRIES_KEPT = 300;
const TALKS_KEPT = 100;
const TEXT_KEPT = 50000;
const SAVE_DELAY_MS = 1500;
const VERSION = 1;

/*
 * Each team's talk, kept in one file on this PC for 30 days like the recordings, so it is still
 * there after a restart. Saving waits a moment so a burst of steps is written once. With no file
 * it is kept in memory only.
 */
const createConversations = ({ file = null, fs = nodeFs, now = Date.now, delay = SAVE_DELAY_MS, log = () => {} } = {}) => {
  let talks = new Map();
  let timer = null;

  const fresh = (entry) => Boolean(entry) && typeof entry === 'object' && Number.isFinite(entry.at) && now() - entry.at < KEEP_DAYS * DAY_MS;

  const kept = (entry) => (typeof entry.text === 'string' && entry.text.length > TEXT_KEPT ? { ...entry, text: `${entry.text.slice(0, TEXT_KEPT)}…` } : entry);

  const write = () => {
    timer = null;
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temp = `${file}.tmp`;
      const body = Object.fromEntries([...talks].map(([key, list]) => [key, list.map(kept)]));
      fs.writeFileSync(temp, JSON.stringify({ version: VERSION, talks: body }), 'utf8');
      fs.renameSync(temp, file);
    } catch (error) {
      log(`the talk could not be kept: ${error.message}`);
    }
  };

  const soon = () => {
    if (timer || !file) return;
    timer = setTimeout(write, delay);
    if (timer && typeof timer.unref === 'function') timer.unref();
  };

  const flush = () => {
    if (!timer) return;
    clearTimeout(timer);
    write();
  };

  /* The quietest talks go first when there are too many. */
  const trimTo = (count) => {
    if (talks.size <= count) return;
    const lastAt = (list) => (list.length ? list[list.length - 1].at : 0);
    talks = new Map([...talks].sort(([, a], [, b]) => lastAt(b) - lastAt(a)).slice(0, count));
  };

  const load = () => {
    if (!file) return;
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      const body = saved && saved.version === VERSION && saved.talks && typeof saved.talks === 'object' ? saved.talks : {};
      talks = new Map(Object.entries(body)
        .map(([key, list]) => [key, (Array.isArray(list) ? list : []).filter(fresh).slice(-ENTRIES_KEPT)])
        .filter(([, list]) => list.length));
      trimTo(TALKS_KEPT);
    } catch {
      talks = new Map();
    }
  };

  const entries = (key) => talks.get(String(key)) || [];

  const listOf = (key) => {
    const name = String(key);
    if (!talks.has(name)) {
      trimTo(TALKS_KEPT - 1);
      talks.set(name, []);
    }
    return talks.get(name);
  };

  const add = (key, entry) => {
    const list = listOf(key);
    list.push(entry);
    if (list.length > ENTRIES_KEPT) list.splice(0, list.length - ENTRIES_KEPT);
    soon();
    return entry;
  };

  const insertBefore = (key, before, entry) => {
    const list = listOf(key);
    const at = list.indexOf(before);
    if (at < 0) list.push(entry);
    else list.splice(at, 0, entry);
    if (list.length > ENTRIES_KEPT) list.splice(0, list.length - ENTRIES_KEPT);
    soon();
    return entry;
  };

  /* Entries older than 30 days go; answers the talks that lost any. */
  const prune = () => {
    const changed = [];
    [...talks].forEach(([key, list]) => {
      const left = list.filter(fresh);
      if (left.length === list.length) return;
      changed.push(key);
      if (left.length) talks.set(key, left);
      else talks.delete(key);
    });
    if (changed.length) soon();
    return changed;
  };

  const deleteAll = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    talks = new Map();
    if (!file) return;
    try { fs.rmSync(file, { force: true }); } catch (error) { log(`the kept talk could not be deleted: ${error.message}`); }
  };

  load();

  return { entries, add, insertBefore, touch: soon, prune, flush, deleteAll, keys: () => [...talks.keys()] };
};

module.exports = { KEEP_DAYS, ENTRIES_KEPT, TALKS_KEPT, TEXT_KEPT, createConversations };
