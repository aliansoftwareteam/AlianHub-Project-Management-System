const { spawn, execFile } = require('child_process');
const nodeFs = require('fs');
const os = require('os');
const path = require('path');
const { createParser } = require('./parser');
const { fenceSettings } = require('./fence/settings');
const { systemTool } = require('../helpers/systemTool');

const TOOLS = 'Read,Glob,Grep,Edit,Write,Agent';
const TOOLS_WITHOUT_FILES = 'Agent';
const MCP_SERVER = 'alianhub';
const LEAD_PASS_ENV = 'AH_PASS_LEAD';
const STDERR_KEEP = 4000;

/* The pass is only ever named here; Claude Code fills it in from its own environment. */
const mcpConfig = (mcpUrl) => ({
  mcpServers: { [MCP_SERVER]: { type: 'http', url: mcpUrl, headers: { Authorization: `Bearer \${${LEAD_PASS_ENV}}` } } },
});

const PASS_ENV = /^AH_PASS_[A-Z0-9_]{1,60}$/;

/*
 * `helperServers` are the server names each helper's own entry in `agents` uses; the fence must allow them too.
 * This PC's own Claude Code settings and CLAUDE.md files would reach every job ahead of the workspace's master rules, so
 * none are read; the fence's settings come with --settings, which still applies.
 */
const buildArgs = ({ root, mcpUrl, resume = null, model = null, agents = null, agentsFile = null, instructionsFile = null, helperServers = [], tools = TOOLS, runtime, hookFile }) => {
  const args = [
    '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--forward-subagent-text', '--setting-sources', '',
  ];
  if (agentsFile) args.push('--agents', agentsFile);
  else if (agents && Object.keys(agents).length) args.push('--agents', JSON.stringify(agents));
  if (instructionsFile) args.push('--append-system-prompt-file', instructionsFile);
  if (mcpUrl) args.push('--mcp-config', JSON.stringify(mcpConfig(mcpUrl)));
  args.push(
    '--strict-mcp-config',
    '--tools', tools,
    '--permission-mode', 'dontAsk',
    '--settings', JSON.stringify(fenceSettings({ root, mcpServer: mcpUrl ? [MCP_SERVER, ...helperServers] : null, runtime, hookFile })),
  );
  if (model) args.push('--model', String(model));
  if (resume) args.push('--resume', String(resume));
  return args;
};

/*
 * ELECTRON_RUN_AS_NODE lets the fence hook run on the app's own Electron; plain node ignores it.
 * `helperPasses` is { AH_PASS_<NAME>: pass }; a pass left in the app's own environment never reaches a job.
 * `files` is { <helper key>: 'on' | 'off', '': the lead's } for the fence; a job without it has no agent limits on files.
 */
const jobEnv = ({ baseEnv = process.env, pass, helperPasses = {}, root, copiesRoot = root, files = null }) => {
  const env = { ...baseEnv, AH_FENCE_ROOT: root, AH_COPIES_ROOT: copiesRoot, ELECTRON_RUN_AS_NODE: '1' };
  delete env.AH_FILES;
  if (files && typeof files === 'object') env.AH_FILES = JSON.stringify(files);
  Object.keys(env).filter((key) => key.startsWith('AH_PASS_')).forEach((key) => delete env[key]);
  if (pass) env[LEAD_PASS_ENV] = pass;
  Object.entries(helperPasses || {}).forEach(([key, value]) => {
    if (PASS_ENV.test(key) && key !== LEAD_PASS_ENV && value) env[key] = String(value);
  });
  return env;
};

/*
 * Each agent's instructions can run to 12,000 characters, and Windows ends a command line at 32,767, so the helpers and
 * the lead's instructions reach Claude Code as files it reads once at the start. They hold no pass.
 */
const jobFiles = ({ fs = nodeFs, tmpDir = os.tmpdir(), agents = null, instructions = '' } = {}) => {
  const hasAgents = Boolean(agents && Object.keys(agents).length);
  const hasInstructions = typeof instructions === 'string' && instructions.trim() !== '';
  if (!hasAgents && !hasInstructions) return { agentsFile: null, instructionsFile: null, remove: () => {} };
  const dir = fs.mkdtempSync(path.join(tmpDir, 'alianhub-job-'));
  const write = (name, body) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, body, { encoding: 'utf8', mode: 0o600 });
    return file;
  };
  return {
    agentsFile: hasAgents ? write('agents.json', JSON.stringify(agents)) : null,
    instructionsFile: hasInstructions ? write('instructions.md', instructions) : null,
    remove: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} },
  };
};

/* `client_composed` keeps the words as words. Without it Claude Code opens every `@path` in them, which a task's title or comment could name, and takes a leading `/` as a command. */
const userMessage = (text) => `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: String(text) }] }, parent_tool_use_id: null, session_id: '', client_composed: true })}\n`;

const KILL_WAIT_MS = 1500;

/* Pause must end every program of a job within 2 s, so taskkill gets 1.5 s before the parent is killed directly. */
const killTree = (pid, { platform = process.platform, execFileImpl = execFile, waitMs = KILL_WAIT_MS } = {}) => new Promise((resolve) => {
  if (!pid) return resolve();
  if (platform === 'win32') {
    execFileImpl(systemTool('taskkill.exe'), ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: waitMs }, (error) => {
      if (error) {
        try { process.kill(pid, 'SIGKILL'); } catch {}
      }
      resolve();
    });
    return undefined;
  }
  // startJob made the job its own process group; the minus sign ends the whole group.
  for (const target of [-pid, pid]) {
    try { process.kill(target, 'SIGKILL'); } catch {}
  }
  return resolve();
});

/*
 * Starts one job and keeps its input open. `onEvent` gets every event the parser makes; `done`
 * settles with the end event once the program has exited.
 */
const startJob = ({
  bin, cwd, root = cwd, copiesRoot = root, mcpUrl, pass, prompt, resume = null, model = null, agents = null, instructions = '',
  helperPasses = {}, helperServers = [], tools = TOOLS, files = null,
  runtime = process.execPath, hookFile, baseEnv = process.env, fs = nodeFs, tmpDir = os.tmpdir(),
  spawnImpl = spawn, kill = killTree, onEvent = () => {}, onLine = null, log = () => {},
}) => {
  if (!bin || !cwd || !prompt) throw new Error('startJob needs bin, cwd and prompt');
  if (Boolean(mcpUrl) !== Boolean(pass)) throw new Error('startJob needs both mcpUrl and pass, or neither');
  const parser = createParser({ log });
  const promptFiles = jobFiles({ fs, tmpDir, agents, instructions });
  let child;
  try {
    child = spawnImpl(bin, buildArgs({ root, mcpUrl, resume, model, agentsFile: promptFiles.agentsFile, instructionsFile: promptFiles.instructionsFile, helperServers, tools, runtime, hookFile }), {
      cwd, env: jobEnv({ baseEnv, pass, helperPasses, root, copiesRoot, files }), shell: false, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (error) {
    promptFiles.remove();
    throw error;
  }
  let buffer = '';
  let stderr = '';
  let inputOpen = true;
  let stopped = false;

  const write = (text) => {
    if (!inputOpen || !child.stdin || child.stdin.destroyed) return false;
    try {
      child.stdin.write(text);
      return true;
    } catch {
      return false;
    }
  };

  const closeInput = () => {
    if (!inputOpen) return;
    inputOpen = false;
    try { child.stdin.end(); } catch {}
  };

  const emit = (event) => {
    try { onEvent(event); } catch (error) { log(`an event handler failed: ${error.message}`); }
    if (event.type === 'end') closeInput();
  };

  const takeLines = (chunk) => {
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      if (onLine) onLine(line);
      parser.push(line).forEach(emit);
    }
  };

  if (child.stdout) {
    if (child.stdout.setEncoding) child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => takeLines(String(chunk)));
  }
  if (child.stderr) child.stderr.on('data', (chunk) => { stderr = `${stderr}${chunk}`.slice(-STDERR_KEEP); });
  if (child.stdin && child.stdin.on) child.stdin.on('error', () => { inputOpen = false; });

  const done = new Promise((resolve) => {
    let settled = false;
    const settle = (exit) => {
      if (settled) return;
      settled = true;
      if (buffer.trim()) parser.push(buffer).forEach(emit);
      buffer = '';
      const hadEnd = Boolean(parser.ended());
      const end = parser.finish({ ...exit, stderr });
      promptFiles.remove();
      if (!hadEnd) emit(end);
      resolve({ ...end, stopped });
    };
    child.on('error', (error) => settle({ code: null, signal: null, error: error.message }));
    child.on('close', (code, signal) => settle({ code, signal }));
  });

  write(userMessage(prompt));

  return {
    pid: child.pid,
    done,
    sessionId: () => parser.sessionId(),
    say: (text) => write(userMessage(text)),
    stopTask: (taskId) => write(`${JSON.stringify({ type: 'control_request', request_id: `stop-${Date.now()}`, request: { subtype: 'stop_task', task_id: String(taskId) } })}\n`),
    stop: async () => {
      stopped = true;
      closeInput();
      await kill(child.pid);
      return done;
    },
  };
};

module.exports = { KILL_WAIT_MS, TOOLS, TOOLS_WITHOUT_FILES, MCP_SERVER, LEAD_PASS_ENV, PASS_ENV, mcpConfig, buildArgs, jobFiles, jobEnv, userMessage, killTree, startJob };
