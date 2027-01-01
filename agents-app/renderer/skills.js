/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Skills = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const KEY = /^[a-z0-9][a-z0-9._-]{0,79}$/i;
  const LIMITS = Object.freeze({ name: 80, description: 1000, instructions: 4000 });
  const PARTS = Object.freeze(Object.keys(LIMITS));
  const AGENT_MAX = 20;
  const WAITING = Object.freeze(['pending', 'declined']);
  const REASONS = Object.freeze(['required', 'too_long', 'secret_in_body', 'invalid']);

  const isWords = (skill) => Boolean(skill) && skill.form === 'words';

  const stateOf = (skill) => (skill && skill.approval && skill.approval.state) || null;

  const find = (library, key) => (library || []).find((skill) => skill && skill.key === key) || null;

  const byName = (a, b) => String(a.name || a.key).localeCompare(String(b.name || b.key));

  /* A retired skill is gone from the library's lists, as in AlianHub; agents that still name it no longer use it. */
  const groupsOf = (library) => {
    const shown = (library || []).filter((skill) => skill && typeof skill.key === 'string' && !skill.retiredAt);
    const ours = shown.filter((skill) => skill.source === 'data');
    return {
      workspace: ours.filter((skill) => !WAITING.includes(stateOf(skill))).sort(byName),
      waiting: ours.filter((skill) => WAITING.includes(stateOf(skill))).sort(byName),
      builtIn: shown.filter((skill) => skill.source !== 'data').sort(byName),
    };
  };

  const kindOf = (skill) => {
    if (skill.source !== 'data') return 'builtIn';
    return isWords(skill) ? 'words' : 'full';
  };

  const statusOf = (skill) => {
    const state = stateOf(skill);
    if (state === 'pending' || state === 'declined') return state;
    if (skill.pendingChange) return 'change';
    if (skill.enabled === false) return 'off';
    return skill.unavailable ? 'cantRun' : null;
  };

  /* AlianHub's editor writes everything else, so only a words skill the caller may change is changed here. */
  const mayChange = (skill) => Boolean(skill) && skill.mayChange === true && isWords(skill);

  /* An older agent may still name a built-in skill by one of its earlier keys. */
  const names = (skill, key) => skill.key === key || (Array.isArray(skill.aliases) && skill.aliases.includes(key));

  const entryOf = (agent, skill) => (Array.isArray(agent.skills) ? agent.skills : []).find((entry) => entry && names(skill, entry.key)) || null;

  const hasIt = (agent, skill) => {
    const entry = entryOf(agent, skill);
    return Boolean(entry) && entry.enabled !== false;
  };

  const countOf = (skill, agents) => (agents || []).filter((agent) => hasIt(agent, skill)).length;

  const isFull = (agent, skill) => !entryOf(agent, skill) && (Array.isArray(agent.skills) ? agent.skills.length : 0) >= AGENT_MAX;

  /* AlianHub refuses an edit that names a skill it can't find, or one switched off or waiting there, even one the agent has switched off. */
  const savable = (library, key) => {
    const skill = find(library, key);
    return Boolean(skill) && !skill.retiredAt && skill.enabled !== false && !WAITING.includes(stateOf(skill));
  };

  const blockOf = (library, key) => {
    const skill = find(library, key);
    if (stateOf(skill) === 'pending') return 'pending';
    if (!savable(library, key)) return skill ? 'off' : 'cantRun';
    return skill.unavailable ? 'cantRun' : null;
  };

  /* The agent's skills with the keys in `on` switched on and the rest off. What AlianHub would refuse goes unless it is on; without the library everything named stays. */
  const skillsToSend = (named, on, library = null) => {
    const kept = (named || []).filter((skill) => on.has(skill.key) || !library || savable(library, skill.key))
      .map((skill) => ({ key: skill.key, name: skill.name || skill.key, enabled: on.has(skill.key), ...(Array.isArray(skill.actions) ? { actions: skill.actions } : {}) }));
    const added = [...on].filter((key) => !(named || []).some((skill) => skill.key === key))
      .map((key) => ({ key, name: (find(library, key) || {}).name || key, enabled: true }));
    return [...kept, ...added];
  };

  const switchedOn = (agent, skill, on) => {
    const named = Array.isArray(agent.skills) ? agent.skills : [];
    const keys = new Set(named.filter((entry) => entry && entry.enabled !== false).map((entry) => entry.key));
    const entry = entryOf(agent, skill);
    const key = entry ? entry.key : skill.key;
    if (on) keys.add(key);
    else keys.delete(key);
    return keys;
  };

  const textOf = (part, value) => {
    const text = String(value || '').trim();
    return part === 'name' ? text.replace(/\s+/g, ' ') : text;
  };

  const partsOf = (values) => Object.fromEntries(PARTS.map((part) => [part, textOf(part, values && values[part])]));

  const sameParts = (a, b) => PARTS.every((part) => textOf(part, a && a[part]) === textOf(part, b && b[part]));

  const formErrors = (values) => {
    const parts = partsOf(values);
    const errors = {};
    PARTS.forEach((part) => {
      if (!parts[part]) errors[part] = 'required';
      else if (parts[part].length > LIMITS[part]) errors[part] = 'too_long';
    });
    return errors;
  };

  /* AlianHub's reasons, by the part each is about; one about anything else is under `other`. */
  const reasonsOf = (errors) => {
    const out = {};
    (errors || []).forEach((error) => {
      const part = PARTS.includes(error && error.field) ? error.field : 'other';
      if (!out[part]) out[part] = REASONS.includes(error && error.code) ? error.code : 'invalid';
    });
    return out;
  };

  const leftOf = (part, value) => Math.max(0, LIMITS[part] - String(value || '').length);

  const overOf = (part, value) => Math.max(0, String(value || '').length - LIMITS[part]);

  return {
    KEY, LIMITS, PARTS, AGENT_MAX, WAITING, isWords, stateOf, groupsOf, kindOf, statusOf, mayChange, hasIt, countOf, isFull, savable, blockOf,
    skillsToSend, switchedOn, partsOf, sameParts, formErrors, reasonsOf, leftOf, overOf,
  };
});
