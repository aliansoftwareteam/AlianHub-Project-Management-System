const nodeFs = require('fs');
const os = require('os');
const path = require('path');
const { redact } = require('./log');

const LOG_LINES = 400;

const hostOf = (url) => {
  try { return new URL(url).host; } catch { return ''; }
};

/* Quoted text and paths in a log line may carry names someone typed; a path may hold spaces, so the rest of its line goes. */
const clean = (line) => redact(line)
  .replace(/"[^"]*"/g, '"…"')
  .replace(/'[^']*'/g, "'…'")
  .replace(/(\b[A-Za-z]:\\|\\\\).*$/, '[a path]')
  .replace(/https?:\/\/[^\s]+/g, (url) => `[${hostOf(url) || 'an address'}]`);

const logTail = (fs, logFile) => {
  const text = [`${logFile}.1`, logFile].map((file) => {
    try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
  }).join('');
  return text.split(/\r?\n/).filter(Boolean).slice(-LOG_LINES).map(clean);
};

/*
 * The plain-text file a person may send to support. Versions, settings that say how the app is set
 * up, job states by count, and the redacted log: no folder contents, file names, task or client
 * text, and no pass or sign-in of any kind.
 */
const buildSupportFile = ({
  fs = nodeFs, now = new Date(), versions = process.versions, platform = `${os.type()} ${os.release()} ${os.arch()}`,
  appVersion, state = {}, settings = {}, folderCheck = {}, jobs = [], logFile,
}) => {
  const counts = jobs.reduce((all, job) => ({ ...all, [job.state || 'unknown']: (all[job.state || 'unknown'] || 0) + 1 }), {});
  const lines = [
    'AlianHub Agents support file',
    `Made: ${now.toISOString()}`,
    '',
    '[Versions]',
    `App: ${appVersion || ''}`,
    `Electron: ${versions.electron || ''}`,
    `Chrome: ${versions.chrome || ''}`,
    `Node: ${versions.node || ''}`,
    `Windows: ${platform}`,
    `Claude: ${(state.claude && state.claude.version) || 'not found'} (${(state.claude && state.claude.phase) || 'unknown'})`,
    '',
    '[Settings]',
    `AlianHub: ${hostOf(settings.workspace) || 'not set'}`,
    `Signed in: ${state.phase === 'connected' ? 'yes' : 'no'}`,
    `Start with Windows: ${settings.startWithWindows === false ? 'off' : 'on'}`,
    `Folder: ${settings.folder ? 'chosen' : 'default'}, ${folderCheck.ok ? 'ready' : (folderCheck.reason || 'unknown')}${folderCheck.cloud ? `, in ${folderCheck.cloud}` : ''}`,
    `Paused: ${settings.paused ? 'yes' : 'no'}`,
    `Jobs now: ${(state.jobs && state.jobs.phase) || 'off'}${state.jobs && state.jobs.restReason ? ` (${state.jobs.restReason})` : ''}`,
    '',
    '[Jobs in the last 30 days]',
    ...(Object.keys(counts).length ? Object.entries(counts).map(([name, n]) => `${name}: ${n}`) : ['none']),
    '',
    `[Log, last ${LOG_LINES} lines]`,
    ...(logFile ? logTail(fs, logFile) : []),
    '',
  ];
  return lines.join('\r\n');
};

const defaultName = (now = new Date()) => `AlianHub Agents support ${now.toISOString().slice(0, 10)}.txt`;

const supportPath = (dir, now) => path.join(dir, defaultName(now));

module.exports = { LOG_LINES, clean, buildSupportFile, defaultName, supportPath };
