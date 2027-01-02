const nodeFs = require('fs');
const path = require('path');

const MAX_BYTES = 1024 * 1024;

/* A last line of defence: callers never pass secrets, but a server's error text might echo one. */
const redact = (text) => String(text)
  .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
  .replace(/\b(ahp_[A-Za-z0-9]+)/g, '[redacted]')
  .replace(/((?:code|state|token|verifier|refresh[-_]?token|access[-_]?token|password|code_challenge)=)[^&\s"']+/gi, '$1[redacted]')
  .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[redacted]');

const createLog = ({ dir, fs = nodeFs, now = () => new Date() }) => {
  const file = path.join(dir, 'main.log');
  const write = (level, message) => {
    const line = `${now().toISOString()} ${level} ${redact(message)}\n`;
    try {
      fs.mkdirSync(dir, { recursive: true });
      try {
        if (fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
      } catch {}
      fs.appendFileSync(file, line, 'utf8');
    } catch {}
  };
  return { info: (message) => write('INFO', message), warn: (message) => write('WARN', message), error: (message) => write('ERROR', message), file };
};

module.exports = { redact, createLog };
