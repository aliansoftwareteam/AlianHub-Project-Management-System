/* What both windows and the main process need: the app's words by their key, a time, a text cut to length, an id, and a call that may break. */
/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Shared = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const OBJECT_ID = /^[a-f0-9]{24}$/i;

  const lookup = (strings, key) => String(key || '').split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), strings);

  /* A name without a value stays in the text, so a missing one is seen. */
  const fill = (text, params = {}) => String(text || '').replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined ? match : String(params[name])));

  const clip = (text, max) => {
    const s = String(text == null ? '' : text).trim();
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  };

  /* The app's times are 24-hour, whatever the computer's own clock shows. */
  const timeOf = (ms) => {
    if (!ms) return '';
    const d = new Date(ms);
    return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  };

  const hostOf = (url) => {
    try {
      return new URL(url).host;
    } catch {
      return '';
    }
  };

  /* A call that breaks counts as one that failed, so nothing stays locked behind it. */
  const tried = async (call) => {
    try {
      return await call();
    } catch {
      return null;
    }
  };

  /* A question is over once the answer was taken, and also when someone answered it elsewhere or it is gone. */
  const settled = (outcome) => ['ok', 'taken', 'gone'].includes(outcome);

  /* A window's own words: `strings` is a function, because they arrive after the window has opened. */
  const wordsOf = (strings) => {
    const find = (key) => lookup(strings(), key);

    const t = (key, params) => {
      const text = find(key);
      return typeof text === 'string' ? fill(text, params) : '';
    };

    const yesKey = (kind) => (typeof kind === 'string' && typeof find(`needs.yesBy.${kind}`) === 'string' ? `needs.yesBy.${kind}` : 'needs.yes');

    const keysWords = (shortcut) => {
      const names = { CommandOrControl: t('shortcut.ctrl'), Alt: t('shortcut.alt'), Shift: t('shortcut.shift'), Space: t('shortcut.space') };
      const parts = String(shortcut || '').split('+').filter(Boolean).map((part) => names[part] || part);
      return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${t('shortcut.and')} ${parts[parts.length - 1]}`;
    };

    const fillStaticText = () => {
      document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
      document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => { node.setAttribute('placeholder', t(node.dataset.i18nPlaceholder)); });
      document.querySelectorAll('[data-i18n-label]').forEach((node) => { node.setAttribute('aria-label', t(node.dataset.i18nLabel)); });
    };

    return { lookup: find, t, yesKey, keysWords, fillStaticText };
  };

  return { OBJECT_ID, lookup, fill, clip, timeOf, hostOf, tried, settled, wordsOf };
});
