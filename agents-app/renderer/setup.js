/* First start, the three connections, the try-out and the settings. Loaded by the window and by the tests. */
/* global module */
((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Setup = api;
})(typeof self !== 'undefined' ? self : this, () => {
  /* First start has no agents yet, so it shows a made-up team: the blue lead in the middle and four helpers. */
  const WELCOME_TEAM = [
    { shape: 'bloom', colour: 'violet' }, { shape: 'star', colour: 'tangerine' }, { shape: 'pebble', colour: 'blue' },
    { shape: 'trefoil', colour: 'leaf' }, { shape: 'gumdrop', colour: 'coral' },
  ];
  const WAKE_STAGGER_MS = 140;
  const STEP_ICONS = { alianhub: 'world', claude: 'user', folder: 'folder' };

  /* How far the person got with the three things; every part of it is kept by the app across restarts. */
  const connectProgress = (state = {}) => {
    const alianhub = state.phase === 'connected';
    const claude = Boolean(state.claude && state.claude.phase === 'ready');
    const folder = Boolean(state.folderChosen && state.folder && state.folder.ok);
    const done = [alianhub, claude, folder].filter(Boolean).length;
    const keys = ['connectProgress.three', alianhub ? 'connectProgress.two' : 'connectProgress.twoNoAlianHub', 'connectProgress.one', 'connectProgress.none'];
    const next = [!alianhub && 'alianhub', !claude && 'claude', !folder && 'folder'].find(Boolean) || null;
    return { alianhub, claude, folder, done, key: keys[done], next };
  };

  const welcomeOf = (step) => (step === 'awake'
    ? { title: 'welcome.awakeTitle', body: 'welcome.awakeBody', button: 'welcome.connect', asleep: false, next: 'connect' }
    : { title: 'welcome.asleepTitle', body: 'welcome.asleepBody', button: 'welcome.wake', asleep: true, next: 'awake' });

  const create = (ctx) => {
    const { t, el, byId, avatarNode, Icons, TeamView } = ctx;
    const agents = () => window.agents;
    let capturing = false;
    let wasReady = null;

    const say = (node, key, params) => {
      node.textContent = key ? t(key, params) : '';
      node.hidden = !key;
    };

    const renderWelcome = (state) => {
      const words = welcomeOf(state.setupStep);
      byId('welcome-title').textContent = t(words.title);
      byId('welcome-body').textContent = t(words.body);
      byId('welcome-button').textContent = t(words.button);
      const faces = byId('welcome-faces');
      const key = String(words.asleep);
      if (faces.dataset.key !== key) {
        const waking = faces.dataset.key === 'true' && !words.asleep;
        faces.dataset.key = key;
        faces.replaceChildren(...WELCOME_TEAM.map((look, index) => el('li', {}, [avatarNode('', {
          look, size: 'lg', mood: words.asleep ? 'asleep' : 'ready', wake: waking ? (index + 1) * WAKE_STAGGER_MS : 0,
        })])));
      }
    };

    const nextWelcome = async () => {
      const state = ctx.current();
      const words = welcomeOf(state && state.setupStep);
      await agents().setSetupStep(words.next);
    };

    const renderConnect = (state) => {
      const progress = connectProgress(state);
      byId('connect-say').textContent = t(progress.key);
      Object.entries(STEP_ICONS).forEach(([step, icon]) => {
        const mark = byId(`mark-${step}`);
        mark.classList.toggle('setup-step__mark--done', progress[step]);
        const want = progress[step] ? 'check' : icon;
        if (mark.dataset.icon !== want || !mark.childElementCount) Icons.draw(mark, want);
      });
      const folder = state.folder || {};
      byId('connect-folder-use').hidden = Boolean(state.folderChosen) || !folder.ok;
      byId('connect-folder-chosen').hidden = !progress.folder;
      const next = byId('connect-next');
      const ready = progress.done >= 3;
      next.hidden = !ready;
      if (ready && wasReady === false && !byId('view-connect').hidden) next.focus();
      wasReady = ready;
      return progress;
    };

    /* Focus lands on the first of the three things still to do, so a restart opens where the person stopped. */
    const focusNext = (state) => {
      const { next } = connectProgress(state);
      const target = { alianhub: 'workspace', claude: 'claude-sign-in', folder: 'connect-folder-use' }[next] || 'connect-next';
      const node = byId(target);
      if (node && !node.hidden && node.offsetParent !== null) node.focus();
    };

    /* The try-out shows the lead's line from its own steps, in the team screen's words. */
    const renderTryOut = (state) => {
      const run = (state && state.tryOut) || { phase: 'idle', steps: [] };
      const working = run.phase === 'working';
      const start = byId('tryout-start');
      const stop = byId('tryout-stop');
      const focused = document.activeElement;
      start.hidden = working;
      start.textContent = t(run.phase === 'idle' ? 'tryOut.start' : 'tryOut.again');
      stop.hidden = !working;
      if (focused === start && working) stop.focus();
      if (focused === stop && !working) start.focus();
      byId('tryout-folder').hidden = run.phase !== 'done';
      const now = byId('tryout-now');
      now.hidden = !working;
      if (working) {
        const team = TeamView.createTeam([{ key: 'lead', name: t('talk.lead'), role: 'lead' }]);
        (run.steps || []).forEach((step) => TeamView.applyStep(team, step));
        const lead = team.agents.get('lead');
        const key = JSON.stringify([lead.mood, lead.line]);
        if (now.dataset.key !== key) {
          now.dataset.key = key;
          now.replaceChildren(avatarNode(lead.name, { lead: true, size: 'sm', mood: lead.mood, live: true }), el('span', { text: t(lead.line.key, lead.line.params) }));
        }
      }
      const statusKey = {
        working: 'tryOut.working', done: 'tryOut.done',
      }[run.phase] || (run.phase === 'failed' ? `tryOut.${{ notReady: 'notReady', start: 'startFailed', limit: 'limit' }[run.reason] || 'claude'}` : null);
      byId('tryout-status').textContent = statusKey ? t(statusKey) : '';
      const reply = byId('tryout-reply');
      reply.hidden = run.phase !== 'done';
      if (run.phase === 'done') reply.textContent = run.reply || run.answer || '';
    };

    const keysWords = (shortcut) => {
      const names = { CommandOrControl: t('shortcut.ctrl'), Alt: t('shortcut.alt'), Shift: t('shortcut.shift'), Space: t('shortcut.space') };
      const parts = String(shortcut || '').split('+').filter(Boolean).map((part) => names[part] || part);
      return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${t('shortcut.and')} ${parts[parts.length - 1]}`;
    };

    /* A time field follows the computer's language and may show a 12-hour clock; the app's times are 24-hour, as on the agreed screens. */
    const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

    const setTime = (select, value) => {
      if (document.activeElement === select) return;
      const times = HALF_HOURS.includes(value) ? HALF_HOURS : [...HALF_HOURS, value].sort();
      const key = times.join();
      if (select.dataset.key !== key) {
        select.dataset.key = key;
        select.replaceChildren(...times.map((time) => el('option', { value: time, text: time })));
      }
      select.value = value;
    };

    const renderPrefs = (state) => {
      const prefs = state.prefs || {};
      ['stayAwake', 'byClock', 'sounds'].forEach((key) => byId(`pref-${key}`).setAttribute('aria-checked', String(Boolean(prefs[key]))));
      const quiet = prefs.quiet || { on: false, from: '20:00', to: '09:00' };
      byId('pref-quiet').setAttribute('aria-checked', String(Boolean(quiet.on)));
      byId('quiet-times').hidden = !quiet.on;
      setTime(byId('quiet-from'), quiet.from);
      setTime(byId('quiet-to'), quiet.to);
      const shortcut = state.shortcut || {};
      byId('keys-now').textContent = t('settings.keysNow', { keys: keysWords(shortcut.accelerator) });
      byId('keys-capture').hidden = !capturing;
      byId('keys-change').hidden = capturing;
      if (!capturing && shortcut.accelerator && shortcut.ok === false && byId('keys-message').hidden) say(byId('keys-message'), 'settings.keysTaken', { keys: keysWords(shortcut.accelerator) });
      const list = byId('leaves-list');
      if (!list.childElementCount) list.replaceChildren(...(ctx.lookup('leaves.items') || []).map((text) => el('li', { text })));
    };

    const stopCapture = (focusChange = true) => {
      capturing = false;
      agents().captureKeys(false);
      renderPrefs(ctx.current());
      if (focusChange) byId('keys-change').focus();
    };

    const onKey = async (event) => {
      if (!capturing) return;
      if (event.key === 'Tab') return;
      event.preventDefault();
      if (event.key === 'Escape') {
        say(byId('keys-message'), null);
        stopCapture();
        return;
      }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
      const keys = { key: event.key, code: event.code, ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey, metaKey: event.metaKey };
      const res = await agents().setShortcut(keys);
      if (res && res.ok) {
        say(byId('keys-message'), 'settings.keysSaved', { keys: keysWords(res.accelerator) });
        stopCapture();
        return;
      }
      if (res && res.reason === 'taken') say(byId('keys-message'), 'settings.keysTaken', { keys: keysWords(res.accelerator) });
      else say(byId('keys-message'), 'settings.keysBad');
    };

    const saveQuiet = async (on) => {
      const from = byId('quiet-from').value;
      const to = byId('quiet-to').value;
      const res = await agents().setPrefs({ quiet: { on, from, to } });
      say(byId('quiet-message'), res && res.ok ? (on ? 'settings.quietSaved' : null) : 'settings.quietBad');
    };

    const wire = () => {
      byId('welcome-button').addEventListener('click', () => nextWelcome());
      byId('connect-folder-use').addEventListener('click', () => agents().useFolder());
      byId('tryout-start').addEventListener('click', () => agents().tryOut());
      byId('tryout-stop').addEventListener('click', () => agents().stopTryOut());
      byId('tryout-folder').addEventListener('click', () => agents().openTryOutFolder());
      document.querySelectorAll('[data-pref]').forEach((node) => node.addEventListener('click', () => {
        const prefs = (ctx.current() && ctx.current().prefs) || {};
        agents().setPrefs({ [node.dataset.pref]: !prefs[node.dataset.pref] });
      }));
      byId('pref-quiet').addEventListener('click', () => {
        const quiet = (ctx.current() && ctx.current().prefs && ctx.current().prefs.quiet) || {};
        saveQuiet(!quiet.on);
      });
      ['quiet-from', 'quiet-to'].forEach((id) => byId(id).addEventListener('change', () => saveQuiet(true)));
      byId('keys-change').addEventListener('click', () => {
        capturing = true;
        say(byId('keys-message'), null);
        agents().captureKeys(true);
        renderPrefs(ctx.current());
        byId('keys-field').value = '';
        byId('keys-field').focus();
      });
      byId('keys-cancel').addEventListener('click', () => stopCapture());
      byId('keys-field').addEventListener('keydown', onKey);
      byId('keys-field').addEventListener('blur', (event) => {
        if (capturing && event.relatedTarget !== byId('keys-cancel')) stopCapture(false);
      });
    };

    return { renderWelcome, renderConnect, focusNext, renderTryOut, renderPrefs, keysWords, wire };
  };

  return { connectProgress, welcomeOf, create };
});
