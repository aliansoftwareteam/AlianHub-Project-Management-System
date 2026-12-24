/* The workspace's master rules on Settings: the kinds of action, the choices each offers, and whether anything changed. */
/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MasterRules = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const WORDS_MAX = 4000;
  const KINDS = Object.freeze(['read', 'files', 'read_apps', 'comment', 'draft', 'tasks', 'send', 'delete']);
  const READ_KINDS = Object.freeze(['read', 'files', 'read_apps']);

  /* A read cannot wait for a yes, so it is only ever Allowed or Never. */
  const choicesFor = (kind) => (READ_KINDS.includes(kind) ? ['self', 'never'] : ['self', 'ask', 'never']);

  const limitsOf = (stored) => Object.fromEntries(KINDS.map((kind) => {
    const choice = stored && stored[kind];
    return [kind, choicesFor(kind).includes(choice) ? choice : 'self'];
  }));

  const changed = (kept, words, limits) => Boolean(kept) && (String(words).trim() !== kept.words || KINDS.some((kind) => limits[kind] !== kept.limits[kind]));

  return { WORDS_MAX, KINDS, choicesFor, limitsOf, changed };
});
