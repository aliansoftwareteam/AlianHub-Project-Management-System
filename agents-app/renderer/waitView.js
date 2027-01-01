/* Why work has to wait, in words from locales/en.json, and the one thing to press. */
/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WaitView = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const KINDS = {
    signed_out: { title: 'wait.signedOutTitle', body: 'wait.signedOutBody', button: 'wait.signedOutButton', action: 'signIn', icon: 'lock' },
    claude_signed_out: { title: 'wait.claudeTitle', body: 'wait.claudeBody', button: 'wait.claudeButton', action: 'claudeSignIn', icon: 'user' },
    plan_limit: { title: 'wait.planTitle', body: 'wait.planBody', button: 'wait.planButton', action: 'teams', icon: 'clock' },
    offline: { title: 'wait.offlineTitle', body: 'wait.offlineBody', button: 'wait.offlineButton', action: 'retry', icon: 'wifi-off' },
    server_down: { title: 'wait.serverTitle', body: 'wait.serverBody', button: 'wait.serverButton', action: 'retry', icon: 'cloud-off' },
    asleep: { title: 'wait.asleepTitle', body: 'wait.asleepBody', button: 'wait.asleepButton', action: 'wake', icon: 'zzz' },
    folder_missing: { title: 'wait.folderTitle', body: 'wait.folderBody', button: 'wait.folderButton', action: 'folder', icon: 'folder' },
    personal_off: { title: 'wait.personalTitle', body: 'wait.personalBody', button: 'wait.personalButton', action: 'retry', icon: 'lock' },
    ai_off: { title: 'wait.aiTitle', body: 'wait.aiBody', button: 'wait.aiButton', action: 'retry', icon: 'lock' },
  };

  /* AlianHub's codes for what the workspace itself switched off. Where such a refusal answers the person, its words
   * are the card's own: they say who can change it. */
  const HELD = ['personal_off', 'ai_off'];
  const heldWords = (code) => (HELD.includes(code) ? KINDS[code].body : null);

  /* Why a team didn't get a job, where AlianHub says why. */
  const NOT_GIVEN = ['awaiting_approval', 'text', 'only_its_owner'];
  const giveWords = (code) => (NOT_GIVEN.includes(code) ? `teams.give.${code}` : heldWords(code));

  const pad = (n) => String(n).padStart(2, '0');
  const clock = (ms) => {
    const d = new Date(ms);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  /* The reason to show, most pressing first; null when nothing has to wait. */
  const reasonOf = (state = {}) => {
    const jobs = state.jobs || {};
    if (state.phase === 'signedOut' && state.error && state.error.key === 'errors.signedOut' && state.setupDone) return 'signed_out';
    if (state.phase !== 'connected') return null;
    if (jobs.paused) return null;
    if (jobs.phase === 'resting' && KINDS[jobs.restReason]) return jobs.restReason;
    if (jobs.trouble && KINDS[jobs.trouble]) return jobs.trouble;
    if (jobs.wokeAt) return 'asleep';
    if (state.folder && state.folder.reason === 'missing') return 'folder_missing';
    return null;
  };

  const waitFor = (state = {}) => {
    const reason = reasonOf(state);
    if (!reason) return null;
    const kind = KINDS[reason];
    const until = reason === 'plan_limit' ? (state.jobs || {}).restingUntil : null;
    const params = until ? { time: clock(until) } : {};
    return {
      reason,
      title: { key: until || reason !== 'plan_limit' ? kind.title : `${kind.title}NoTime`, params },
      body: { key: until || reason !== 'plan_limit' ? kind.body : `${kind.body}NoTime`, params },
      button: { key: kind.button, params: {} },
      action: kind.action,
      icon: kind.icon,
    };
  };

  return { KINDS, heldWords, giveWords, reasonOf, waitFor, clock };
});
