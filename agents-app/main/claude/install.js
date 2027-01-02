const { spawn } = require('child_process');
const { systemTool } = require('../helpers/systemTool');

const INSTALLER_URL = 'https://claude.ai/install.ps1';
const INSTALL_TIMEOUT_MS = 10 * 60 * 1000;

/* Anthropic's own published Windows installer, exactly as its setup page gives it. */
const installCommand = () => ({
  file: systemTool('WindowsPowerShell\\v1.0\\powershell.exe'),
  args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `irm ${INSTALLER_URL} | iex`],
});

const createInstaller = ({ spawnImpl = spawn, command = installCommand(), timeoutMs = INSTALL_TIMEOUT_MS, timers = { setTimeout, clearTimeout } } = {}) => {
  let running = null;

  const install = ({ agreed } = {}) => {
    if (agreed !== true) return Promise.resolve({ ok: false, reason: 'notAgreed' });
    if (running) return running;
    running = new Promise((resolve) => {
      let child;
      try {
        child = spawnImpl(command.file, command.args, { windowsHide: true, stdio: 'ignore', shell: false });
      } catch {
        resolve({ ok: false, reason: 'couldNotStart' });
        return;
      }
      const timer = timers.setTimeout(() => {
        try { child.kill(); } catch {}
        resolve({ ok: false, reason: 'tooSlow' });
      }, timeoutMs);
      child.on('error', () => {
        timers.clearTimeout(timer);
        resolve({ ok: false, reason: 'couldNotStart' });
      });
      child.on('exit', (code) => {
        timers.clearTimeout(timer);
        resolve(code === 0 ? { ok: true } : { ok: false, reason: 'failed', code });
      });
    }).finally(() => { running = null; });
    return running;
  };

  return { install, busy: () => Boolean(running) };
};

module.exports = { installCommand, createInstaller };
