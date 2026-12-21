const { KIND } = require('../claude/parser');

const TEXTS_KEPT = 40;
const STEPS_KEPT = 300;
const OPENED_KEPT = 60;
const HELPER_TOOLS = new Set(['Agent', 'Task']);

const baseName = (file) => String(file || '').split(/[\\/]/).filter(Boolean).pop() || '';

/* What screen 06 lists under "What it did so far", as a key of locales/en.json `closeUp.did`. */
const stepWords = (step, nameOf = (key) => key) => {
  switch (step.kind) {
    case KIND.READING: return step.file ? { key: 'closeUp.did.read', params: { file: baseName(step.file) } } : { key: 'closeUp.did.readNoFile', params: {} };
    case KIND.SEARCHING: return step.text ? { key: 'closeUp.did.looked', params: { what: String(step.text).slice(0, 80) } } : { key: 'closeUp.did.lookedNoWhat', params: {} };
    case KIND.WRITING: return step.file ? { key: 'closeUp.did.wrote', params: { file: baseName(step.file) } } : { key: 'closeUp.did.wroteNoFile', params: {} };
    case KIND.WORKING: return { key: 'closeUp.did.alianhub', params: {} };
    case KIND.HELPER_STARTS: return { key: 'closeUp.did.gave', params: { name: nameOf(step.helper || '') || '' } };
    case KIND.HELPER_DONE: return { key: 'closeUp.did.finished', params: {} };
    default: return null;
  }
};

/*
 * One agent up close (F9): the full text it writes, what it opened, its steps, and the task id
 * Claude Code gave a helper, which `stop_task` needs. Fed with raw stdout lines and parsed steps.
 */
const createCloseUp = ({ now = Date.now, nameOf = (key) => key } = {}) => {
  let runId = null;
  const agents = new Map();
  const helperOf = new Map();

  const reset = (next) => {
    if (next === runId) return;
    runId = next;
    agents.clear();
    helperOf.clear();
  };

  const entry = (key) => {
    if (!agents.has(key)) agents.set(key, { texts: [], opened: [], steps: [], taskId: null, working: false, stopped: false });
    return agents.get(key);
  };

  const keep = (list, item, max) => {
    list.push(item);
    if (list.length > max) list.splice(0, list.length - max);
  };

  const open = (agent, thing) => {
    if (!thing || agent.opened.includes(thing)) return;
    keep(agent.opened, thing, OPENED_KEPT);
  };

  const onAssistant = (msg) => {
    const key = msg.parent_tool_use_id ? helperOf.get(msg.parent_tool_use_id) : 'lead';
    const content = msg.message && Array.isArray(msg.message.content) ? msg.message.content : [];
    content.forEach((part) => {
      if (!part || typeof part !== 'object') return;
      if (part.type === 'tool_use' && HELPER_TOOLS.has(part.name)) {
        const input = part.input || {};
        helperOf.set(part.id, String(input.subagent_type || input.name || 'helper'));
      } else if (part.type === 'text' && key && typeof part.text === 'string' && part.text.trim() && !(msg.message && msg.message.model === '<synthetic>')) {
        keep(entry(key).texts, { text: part.text, at: now() }, TEXTS_KEPT);
      }
    });
  };

  const onSystem = (msg) => {
    if (msg.subtype === 'task_started' && msg.tool_use_id) {
      const key = helperOf.get(msg.tool_use_id) || String(msg.subagent_type || 'helper');
      helperOf.set(msg.tool_use_id, key);
      const agent = entry(key);
      agent.taskId = msg.task_id ? String(msg.task_id) : agent.taskId;
      agent.working = true;
      agent.stopped = false;
    } else if (msg.subtype === 'task_notification' && msg.tool_use_id && helperOf.has(msg.tool_use_id)) {
      entry(helperOf.get(msg.tool_use_id)).working = false;
    }
  };

  const line = (raw, forRun = runId) => {
    reset(forRun);
    let msg;
    try {
      msg = JSON.parse(String(raw || '').trim());
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'assistant') onAssistant(msg);
    else if (msg.type === 'system') onSystem(msg);
  };

  const step = (event, forRun = runId) => {
    reset(forRun);
    if (!event || event.type !== 'step') return;
    const key = event.agent || 'lead';
    const agent = entry(key);
    if (event.kind === KIND.READING) open(agent, baseName(event.file));
    if (event.kind === KIND.SEARCHING) open(agent, event.text ? String(event.text).slice(0, 80) : '');
    if (event.kind === KIND.HELPER_STARTS && event.helper) {
      const helper = entry(String(event.helper));
      helper.working = true;
      helper.stopped = false;
    }
    if (event.kind === KIND.HELPER_DONE) agent.working = false;
    const words = stepWords(event, nameOf);
    if (words) keep(agent.steps, { ...words, at: event.at || now() }, STEPS_KEPT);
  };

  const markStopped = (key) => {
    const agent = entry(key);
    agent.stopped = true;
    agent.working = false;
  };

  const taskIdOf = (key) => (agents.has(key) ? agents.get(key).taskId : null);

  const view = (key) => {
    const agent = agents.get(key) || { texts: [], opened: [], steps: [], taskId: null, working: false, stopped: false };
    return {
      runId,
      key,
      texts: agent.texts.slice(),
      opened: agent.opened.slice(),
      steps: agent.steps.slice(),
      working: agent.working,
      stopped: agent.stopped,
      canStop: key !== 'lead' && Boolean(agent.taskId) && agent.working,
    };
  };

  return { reset, line, step, view, taskIdOf, markStopped, runId: () => runId };
};

module.exports = { createCloseUp, stepWords };
