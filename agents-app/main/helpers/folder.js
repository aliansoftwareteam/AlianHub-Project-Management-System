const nodeFs = require('fs');
const path = require('path');
const { within } = require('../claude/fence/hook');

const CLOUD = Object.freeze([
  { kind: 'onedrive', test: (segments, env, full) => segments.some((s) => /^onedrive( - .+)?$/i.test(s)) || [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].some((root) => root && within(root, full)) },
  { kind: 'googledrive', test: (segments) => segments.some((s) => /^(google ?drive|my drive|shared drives)$/i.test(s)) },
]);

const realPath = (fs, dir) => (fs.realpathSync.native ? fs.realpathSync.native(dir) : fs.realpathSync(dir));

const cloudOf = (folder, env = process.env) => {
  const full = path.resolve(folder);
  const segments = full.split(/[\\/]+/).filter(Boolean);
  const found = CLOUD.find((c) => c.test(segments, env, full));
  return found ? found.kind : null;
};

/* { ok, reason: 'missing' | 'notFolder' | 'notWritable' | null, cloud } for the folder the agents may use. */
const checkFolder = (folder, { fs = nodeFs, env = process.env } = {}) => {
  const answer = (reason) => ({ ok: !reason, reason: reason || null, cloud: folder ? cloudOf(folder, env) : null });
  if (!folder || typeof folder !== 'string' || !path.isAbsolute(folder)) return answer('missing');
  let stat;
  try { stat = fs.statSync(folder); } catch { return answer('missing'); }
  if (!stat.isDirectory()) return answer('notFolder');
  const probe = path.join(folder, `.alianhub-check-${process.pid}-${Date.now()}`);
  try {
    fs.writeFileSync(probe, '');
    fs.unlinkSync(probe);
  } catch {
    return answer('notWritable');
  }
  return answer(null);
};

/* The default folder is made on first use; a folder the person chose must already be there. */
const ensureDefault = (folder, { fs = nodeFs } = {}) => {
  try { fs.mkdirSync(folder, { recursive: true }); } catch {}
};

/* A team may be held to a folder inside the chosen one; anything that climbs out keeps the whole folder off limits. */
const fenceRootFor = (folder, teamFolder) => {
  if (!teamFolder) return { ok: true, root: folder };
  const raw = String(teamFolder);
  if (path.isAbsolute(raw) || /^[\\/]/.test(raw) || /:/.test(raw)) return { ok: false };
  const root = path.resolve(folder, raw);
  if (root === path.resolve(folder) || !within(folder, root)) return { ok: false };
  if (raw.split(/[\\/]+/).some((s) => /^\.alianhub$/i.test(s))) return { ok: false };
  return { ok: true, root };
};

/* "Documents, Clients": the last two parts, as the screens show a folder. */
const shortName = (folder) => {
  const parts = String(folder || '').split(/[\\/]+/).filter(Boolean);
  return parts.slice(-2).join(', ');
};

module.exports = { cloudOf, checkFolder, ensureDefault, fenceRootFor, realPath, shortName, within };
