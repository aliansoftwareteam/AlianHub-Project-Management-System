const path = require('path');

const KIND = Object.freeze({
  READING: 'reading',
  SEARCHING: 'searching',
  WRITING: 'writing',
  WORKING: 'working',
  HELPER_STARTS: 'helperStarts',
  HELPER_DONE: 'helperDone',
  TALKING: 'talking',
  ASLEEP: 'asleep',
});

const OUTCOME = Object.freeze({ DONE: 'done', FAILED: 'failed', LIMIT: 'limit', SIGNED_OUT: 'signedOut', PLAN: 'plan', OFFLINE: 'offline' });

const HELPER_TOOLS = new Set(['Agent', 'Task']);
const QUIET_SYSTEM = new Set(['task_started', 'task_progress', 'task_updated', 'task_summary', 'post_turn_summary', 'thinking_tokens', 'status', 'compact_boundary', 'hook_started', 'hook_response', 'hook_progress', 'api_retry', 'informational', 'local_command_output', 'files_persisted', 'session_state_changed', 'background_tasks_changed']);
const QUIET_TYPES = new Set(['stream_event', 'control_response', 'control_request', 'control_cancel_request', 'keep_alive', 'tool_progress', 'auth_status', 'tool_use_summary', 'prompt_suggestion', 'streamlined_text', 'streamlined_tool_use_summary']);
const TEXT_MAX = 500;

const LIMIT = /usage limit|hit your (usage )?limit|limit reached|rate[ _-]?limit|out of (extra )?usage|session limit/i;
const PLAN = /billing[ _-]?error|does(?:n't| not) (?:have|include) (?:access to )?claude code|not available (?:on|with|for) your (?:current )?(?:plan|subscription|account)|upgrade (?:to|your) (?:a )?(?:pro|max|paid|plan)|credit balance is too low|subscription (?:does(?:n't| not) include|required)/i;
const AUTH = /invalid api key|please run \/login|oauth token (?:has )?expired|token (?:has )?expired|not (?:logged|signed) in|authentication[ _-]?(?:failed|error)|invalid (?:bearer|x-api-key|credentials)|unauthori[sz]ed/i;
const OFFLINE = /connection error|fetch failed|network (?:error|is unreachable)|getaddrinfo|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|socket hang up|unable to connect/i;
const ASSISTANT_ERRORS = { rate_limit: OUTCOME.LIMIT, authentication_failed: OUTCOME.SIGNED_OUT, billing_error: OUTCOME.PLAN };

const clip = (text) => {
  const s = String(text == null ? '' : text).trim();
  return s.length > TEXT_MAX ? `${s.slice(0, TEXT_MAX - 1)}…` : s;
};

const toMs = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) {
    const parsed = Date.parse(String(value || ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return n < 1e12 ? n * 1000 : n;
};

/* Older versions end a limited turn with "…limit reached|<epoch seconds>". */
const resetFromText = (text) => {
  const match = String(text || '').match(/\|(\d{9,13})\b/);
  return match ? toMs(match[1]) : null;
};

const classify = (text) => {
  if (LIMIT.test(text)) return OUTCOME.LIMIT;
  if (PLAN.test(text)) return OUTCOME.PLAN;
  if (AUTH.test(text)) return OUTCOME.SIGNED_OUT;
  if (OFFLINE.test(text)) return OUTCOME.OFFLINE;
  return OUTCOME.FAILED;
};

const textOf = (content) => (Array.isArray(content) ? content.filter((c) => c && c.type === 'text').map((c) => c.text).join('\n') : String(content || ''));

const searchWords = (name, input = {}) => input.pattern || input.query || input.text || input.glob || name;

const stepForTool = (name, input = {}) => {
  if (name === 'Read' || name === 'NotebookRead') return { kind: KIND.READING, file: input.file_path || input.notebook_path || null };
  if (name === 'Write' || name === 'Edit' || name === 'MultiEdit' || name === 'NotebookEdit') return { kind: KIND.WRITING, file: input.file_path || input.notebook_path || null };
  if (name === 'Glob' || name === 'Grep') return { kind: KIND.SEARCHING, text: clip(searchWords(name, input)) };
  if (String(name).startsWith('mcp__')) {
    const action = String(name).split('__').slice(2).join('__') || String(name);
    if (/search|list|find|next|lookup/i.test(action)) return { kind: KIND.SEARCHING, text: clip(input.query || input.text || action) };
    return { kind: KIND.WORKING, text: action };
  }
  return null;
};

const createParser = ({ log = () => {} } = {}) => {
  const helperOf = new Map();
  const helpersDone = new Set();
  let sessionId = null;
  let ended = null;
  let limitResetsAt = null;
  let assistantError = null;
  let lastLeadText = '';

  const helperDone = (toolUseId) => {
    if (helpersDone.has(toolUseId)) return [];
    helpersDone.add(toolUseId);
    return [{ type: 'step', agent: helperOf.get(toolUseId), kind: KIND.HELPER_DONE, text: '' }];
  };

  const agentOf = (msg) => (msg.parent_tool_use_id ? helperOf.get(msg.parent_tool_use_id) || 'helper' : 'lead');

  const onAssistant = (msg) => {
    const events = [];
    const message = msg.message || {};
    const agent = agentOf(msg);
    if (msg.error && ASSISTANT_ERRORS[msg.error]) assistantError = ASSISTANT_ERRORS[msg.error];
    else if (msg.error) assistantError = OUTCOME.FAILED;
    for (const part of Array.isArray(message.content) ? message.content : []) {
      if (!part || typeof part !== 'object') continue;
      if (part.type === 'tool_use' && HELPER_TOOLS.has(part.name)) {
        const input = part.input || {};
        const helper = String(input.subagent_type || input.name || 'helper');
        helperOf.set(part.id, helper);
        events.push({ type: 'step', agent, kind: KIND.HELPER_STARTS, helper, text: clip(input.description || input.prompt || '') });
      } else if (part.type === 'tool_use') {
        const step = stepForTool(part.name, part.input || {});
        if (step) events.push({ type: 'step', agent, ...step });
        else log(`unknown tool ${part.name}`);
      } else if (part.type === 'text' && part.text && part.text.trim()) {
        if (agent === 'lead') lastLeadText = part.text;
        if (message.model === '<synthetic>') continue;
        events.push({ type: 'step', agent, kind: KIND.TALKING, text: part.text.trim() });
      }
    }
    return events;
  };

  const onUser = (msg) => {
    const events = [];
    const content = msg.message && Array.isArray(msg.message.content) ? msg.message.content : [];
    for (const part of content) {
      if (!part || part.type !== 'tool_result' || !helperOf.has(part.tool_use_id)) continue;
      if (/launched/i.test(textOf(part.content)) && !part.is_error) continue;
      events.push(...helperDone(part.tool_use_id));
    }
    return events;
  };

  const onSystem = (msg) => {
    if (msg.subtype === 'init') {
      sessionId = msg.session_id || sessionId;
      return [{ type: 'session', sessionId, model: msg.model || null, version: msg.claude_code_version || null }];
    }
    if (msg.subtype === 'task_started' && msg.tool_use_id && !helperOf.has(msg.tool_use_id)) {
      helperOf.set(msg.tool_use_id, String(msg.subagent_type || 'helper'));
    }
    if (msg.subtype === 'task_notification' && msg.tool_use_id && helperOf.has(msg.tool_use_id) && /completed/i.test(String(msg.status || ''))) {
      return helperDone(msg.tool_use_id);
    }
    if (msg.subtype !== 'task_notification' && !QUIET_SYSTEM.has(msg.subtype)) log(`unknown system message ${msg.subtype}`);
    return [];
  };

  const onRateLimit = (msg) => {
    const info = msg.rate_limit_info || {};
    if (info.status !== 'rejected') return [];
    limitResetsAt = toMs(info.resetsAt) || limitResetsAt;
    return [{ type: 'step', agent: 'lead', kind: KIND.ASLEEP, resetsAt: limitResetsAt }];
  };

  const onResult = (msg) => {
    if (msg.session_id) sessionId = msg.session_id;
    const usage = msg.usage && typeof msg.usage === 'object' ? { input: msg.usage.input_tokens || 0, output: msg.usage.output_tokens || 0 } : null;
    const text = String(msg.result == null ? '' : msg.result);
    const isError = msg.is_error === true || (msg.subtype && msg.subtype !== 'success');
    if (!isError) {
      ended = { type: 'end', outcome: OUTCOME.DONE, text: text || lastLeadText, usage, sessionId };
      return [ended];
    }
    const errorsText = [text, ...(Array.isArray(msg.errors) ? msg.errors.map(String) : [])].join('\n');
    let outcome = classify(errorsText);
    if (outcome === OUTCOME.FAILED && assistantError) outcome = assistantError;
    if (outcome === OUTCOME.FAILED && limitResetsAt) outcome = OUTCOME.LIMIT;
    ended = {
      type: 'end',
      outcome,
      text: clip(errorsText || msg.subtype || ''),
      resetsAt: outcome === OUTCOME.LIMIT ? limitResetsAt || resetFromText(errorsText) : null,
      usage,
      sessionId,
    };
    return [ended];
  };

  const handlers = { assistant: onAssistant, user: onUser, system: onSystem, rate_limit_event: onRateLimit, result: onResult };

  /* One stdout line in, zero or more app events out. A line it cannot read is logged and skipped. */
  const push = (line) => {
    const raw = String(line || '').trim();
    if (!raw) return [];
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      log('a line that is not JSON was skipped');
      return [];
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      log('a line without a type was skipped');
      return [];
    }
    const handler = handlers[msg.type];
    if (!handler) {
      if (!QUIET_TYPES.has(msg.type)) log(`unknown message ${msg.type} was skipped`);
      return [];
    }
    try {
      return handler(msg);
    } catch (error) {
      log(`a ${msg.type} message could not be read: ${error.message}`);
      return [];
    }
  };

  /* After the program exits: the end it reported, or a failure if it reported none. */
  const finish = ({ code = null, signal = null, stderr = '' } = {}) => {
    if (ended) return ended;
    const said = String(stderr || '');
    const outcome = said ? classify(said) : OUTCOME.FAILED;
    ended = {
      type: 'end',
      outcome: outcome === OUTCOME.FAILED && limitResetsAt ? OUTCOME.LIMIT : outcome,
      text: clip(said),
      resetsAt: limitResetsAt || resetFromText(said),
      exitCode: code,
      signal,
      usage: null,
      sessionId,
      noResult: true,
    };
    return ended;
  };

  return { push, finish, sessionId: () => sessionId, ended: () => ended, helpers: () => new Map(helperOf) };
};

const fileName = (file) => (file ? path.win32.basename(String(file)) : '');

module.exports = { KIND, OUTCOME, createParser, classify, resetFromText, stepForTool, fileName, toMs };
