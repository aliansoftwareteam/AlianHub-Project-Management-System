const strings = require('../../locales/en.json');
const { isQuiet } = require('./preferences');

const BODY_MAX = 180;
const ANSWERED = ['ok', 'taken', 'gone'];

const fill = (text, params = {}) => String(text || '').replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined ? match : String(params[name])));

const clip = (text) => {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > BODY_MAX ? `${s.slice(0, BODY_MAX - 1)}…` : s;
};

/*
 * Screen 17 as Windows messages (F16.3, F16.4): one per new question, with Yes, Change it and No.
 * In quiet hours nothing pops up and nothing sounds; on the lock screen no client text is shown.
 * `notify(options, { action, click })` answers a handle with close(), or null where Windows has no
 * messages; then the small window with the same three answers opens instead.
 */
const createAlerts = ({
  notify, openPopup, closePopup = () => {}, openNeeds = () => {}, answer, prefs, locked = () => false,
  words = strings.alerts, yesWords = strings.needs.yesBy, now = () => new Date(), log = () => {},
}) => {
  const seen = new Set();
  const shown = new Map();

  const t = (key, params) => fill(words[key], params);
  const yesOf = (kind) => (typeof kind === 'string' && Object.prototype.hasOwnProperty.call(yesWords, kind) ? yesWords[kind] : yesWords.other);

  const optionsFor = (q, count) => {
    const silent = !prefs().sounds;
    if (count > 1) return { title: t('manyTitle', { count }), body: locked() ? '' : t('manyBody'), silent };
    if (locked()) return { title: t('lockedTitle'), body: t('lockedBody'), silent, actions: [] };
    const who = q.agentName ? t('from', { name: q.agentName }) : '';
    return {
      title: clip(q.title) || t('lockedTitle'),
      body: [who, clip(q.text)].filter(Boolean).join('\n'),
      silent,
      actions: [{ type: 'button', text: yesOf(q.yesKind) }, { type: 'button', text: t('change') }, { type: 'button', text: t('no') }],
    };
  };

  /* Windows closes the message once its button is pressed, so an answer that didn't get through opens the question again. */
  const answerNow = async (q, yes) => {
    let outcome = 'failed';
    try {
      ({ outcome } = await answer(q.proposalId, yes));
    } catch (error) {
      log(`answering from a message failed: ${error.message}`);
    }
    if (!ANSWERED.includes(outcome)) openPopup(q, { failed: outcome });
  };

  const show = (q) => {
    const handle = notify(optionsFor(q, 1), {
      action: (index) => {
        if (locked() || index === 1) return openPopup(q);
        if (index === 0 || index === 2) return answerNow(q, index === 0);
        return undefined;
      },
      click: () => openPopup(q),
    });
    if (handle) shown.set(q.proposalId, handle);
    else openPopup(q);
  };

  /* Called with the open questions after every change; answered or closed ones leave every window. */
  const questionsChanged = (list = []) => {
    const open = new Set(list.map((q) => q.proposalId));
    [...seen].filter((id) => !open.has(id)).forEach((id) => {
      seen.delete(id);
      const handle = shown.get(id);
      shown.delete(id);
      if (handle) {
        try { handle.close(); } catch {}
      }
      closePopup(id);
    });
    const fresh = list.filter((q) => q && q.proposalId && !seen.has(q.proposalId));
    fresh.forEach((q) => seen.add(q.proposalId));
    if (!fresh.length || isQuiet(prefs().quiet, now())) return { shown: 0, quiet: Boolean(fresh.length) };
    if (fresh.length > 1) {
      notify(optionsFor(null, fresh.length), { click: () => openNeeds() });
      return { shown: fresh.length, quiet: false };
    }
    show(fresh[0]);
    return { shown: 1, quiet: false };
  };

  const clear = () => {
    shown.forEach((handle) => {
      try { handle.close(); } catch {}
    });
    shown.clear();
    seen.clear();
  };

  return { questionsChanged, clear };
};

module.exports = { createAlerts };
