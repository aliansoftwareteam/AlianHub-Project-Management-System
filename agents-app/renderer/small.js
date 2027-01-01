(() => {
  const { Icons, TeamView, Faces } = window;
  const params = new URLSearchParams(window.location.search);
  const kind = ['tray', 'ask', 'popup'].includes(params.get('kind')) ? params.get('kind') : 'tray';
  const proposalId = params.get('proposalId') || '';
  const failedBefore = params.get('failed');
  let strings = {};
  let state = null;
  let sentAt = 0;
  let replyNode = null;
  let slowTimer = 0;
  const trayRows = new Map();

  const lookup = (key) => String(key || '').split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), strings);
  const yesKey = (kind) => (typeof kind === 'string' && typeof lookup(`needs.yesBy.${kind}`) === 'string' ? `needs.yesBy.${kind}` : 'needs.yes');
  const t = (key, values = {}) => {
    const text = lookup(key);
    return typeof text === 'string' ? text.replace(/\{(\w+)\}/g, (match, name) => (values[name] === undefined ? match : String(values[name]))) : '';
  };
  const byId = (id) => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const fillStaticText = () => {
    document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => { node.setAttribute('placeholder', t(node.dataset.i18nPlaceholder)); });
    document.querySelectorAll('[data-i18n-label]').forEach((node) => { node.setAttribute('aria-label', t(node.dataset.i18nLabel)); });
  };

  const keysWords = (shortcut) => {
    const names = { CommandOrControl: t('shortcut.ctrl'), Alt: t('shortcut.alt'), Shift: t('shortcut.shift'), Space: t('shortcut.space') };
    const parts = String(shortcut || '').split('+').filter(Boolean).map((part) => names[part] || part);
    return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${t('shortcut.and')} ${parts[parts.length - 1]}`;
  };

  const status = (mood) => {
    const look = TeamView.MOOD_LOOK[mood] || TeamView.MOOD_LOOK.ready;
    const tone = { work: ' pill--work', ask: ' pill--ask' }[look.tone] || '';
    const node = el('span', `pill${tone}`);
    node.append(Icons.icon(look.icon), el('span', '', t(`team.moods.${mood}`)));
    return node;
  };

  const needsWords = (count) => {
    if (count === 0) return t('small.needsNone');
    return count === 1 ? t('small.needsOne') : t('small.needsMany', { count });
  };

  const trayRow = (member) => {
    const face = Faces.node(document, member.name, { lead: member.lead, size: 'sm', mood: member.mood, live: true });
    const pill = status(member.mood);
    const row = el('li', 'small-crew__row');
    row.append(face, el('span', 'small-crew__name', member.name || ''), pill);
    return { row, face, pill, mood: member.mood };
  };

  /* Like the team screen, the faces stop moving after three minutes without a step. */
  const slowNow = () => Boolean(state.jobPhase === 'working' && state.lastStepAt && Date.now() - state.lastStepAt > TeamView.SLOW_MS);

  const watchSlow = () => {
    clearTimeout(slowTimer);
    if (state.jobPhase !== 'working' || !state.lastStepAt) return;
    const left = state.lastStepAt + TeamView.SLOW_MS - Date.now();
    if (left > 0) slowTimer = setTimeout(() => render(state), left + 50);
  };

  const renderTray = () => {
    let title = t('small.idle');
    if (state.phase !== 'connected') title = t('small.signedOut');
    else if (state.paused) title = t('small.paused');
    else if (state.jobPhase === 'working') title = state.agentName ? t('small.working', { name: state.agentName }) : t('small.workingNoName');
    else if (state.jobPhase === 'resting') title = t('small.resting');
    byId('tray-title').textContent = title;
    const crew = byId('tray-faces');
    const key = JSON.stringify(state.members.map((m) => [m.key, m.name, m.lead]));
    if (crew.dataset.key !== key) {
      crew.dataset.key = key;
      trayRows.clear();
      crew.replaceChildren(...state.members.map((member) => {
        const parts = trayRow(member);
        trayRows.set(member.key, parts);
        return parts.row;
      }));
    }
    state.members.forEach((member) => {
      const parts = trayRows.get(member.key);
      if (!parts || parts.mood === member.mood) return;
      parts.mood = member.mood;
      Faces.paint(parts.face, member.mood);
      const pill = status(member.mood);
      parts.pill.replaceWith(pill);
      parts.pill = pill;
    });
    crew.classList.toggle('stage--still', slowNow());
    watchSlow();
    const count = state.questions.length;
    byId('tray-needs').hidden = count === 0;
    byId('tray-needs-text').textContent = needsWords(count);
    byId('tray-line').textContent = state.note || state.line || '';
    const connected = state.phase === 'connected';
    const pause = byId('tray-pause');
    const carryOn = byId('tray-carry-on');
    const focused = document.activeElement;
    pause.hidden = state.paused || !connected;
    carryOn.hidden = !state.paused || !connected;
    if (focused === pause && !carryOn.hidden) carryOn.focus();
    if (focused === carryOn && !pause.hidden) pause.focus();
    byId('tray-form').hidden = !connected;
  };

  const renderAsk = () => {
    const keys = state.shortcut && state.shortcut.ok && state.shortcut.accelerator;
    byId('ask-foot').textContent = keys ? t('small.footnote', { keys: keysWords(state.shortcut.accelerator) }) : t('small.footnoteNone');
    const select = byId('ask-to');
    const showTeams = !state.jobLive && state.teams.length > 1;
    byId('ask-to-row').hidden = !showTeams;
    const options = state.teams.map((team) => `${team._id}|${team.name}`).join(',');
    if (select.dataset.key !== options) {
      const chosen = select.value;
      select.dataset.key = options;
      select.replaceChildren(...state.teams.map((team) => {
        const option = el('option', '', team.name);
        option.value = team._id;
        return option;
      }));
      if (chosen) select.value = chosen;
    }
    byId('ask-pause').textContent = t(state.paused ? 'small.carryOn' : 'small.pause');
  };

  const renderPopup = async () => {
    const question = await window.small.question(proposalId);
    if (!question) {
      byId('popup-title').textContent = t('small.gone');
      ['popup-text', 'popup-undo', 'popup-actions', 'popup-change-form', 'popup-message'].forEach((id) => { byId(id).hidden = true; });
      return;
    }
    byId('popup-title').textContent = question.title || '';
    byId('popup-yes').textContent = t(yesKey(question.yesKind));
    const where = question.where && question.where.name;
    byId('popup-who').textContent = where ? t('small.fromWhere', { name: question.agentName || '', where }) : t('small.from', { name: question.agentName || '' });
    const body = TeamView.questionBody(question).trim();
    byId('popup-text').textContent = body;
    byId('popup-text').hidden = !body;
    const undo = byId('popup-undo');
    undo.className = `question__undo${question.undoable ? '' : ' question__undo--no'}`;
    undo.replaceChildren(Icons.icon(question.undoable ? 'arrow-back-up' : 'alert-triangle'), el('span', '', t(question.undoable ? 'needs.undoable' : 'needs.notUndoable')));
    const lead = Boolean(state && (state.members || []).some((m) => m.lead && m.name === question.agentName));
    byId('popup-face').replaceChildren(Faces.node(document, question.agentName, { lead, mood: 'asking', live: true }));
  };

  const render = (next) => {
    if (!next) return;
    state = next;
    document.body.classList.toggle('motion-off', next.motion === false);
    if (kind === 'tray') renderTray();
    if (kind === 'ask') renderAsk();
  };

  /* The answer to what was just sent: the first words of the app or an agent after it. */
  const showReply = (snapshot) => {
    if (!replyNode || !sentAt || !snapshot) return;
    const answer = [...(snapshot.entries || [])].reverse().find((entry) => (entry.from === 'agent' || entry.from === 'app') && entry.at >= sentAt);
    if (!answer) return;
    if (answer.from === 'agent' && answer.text) replyNode.replaceChildren(window.ChatText.render(document, answer.text, { picture: (alt) => t('talk.picture', { name: alt }) }));
    else replyNode.textContent = answer.text || t(answer.key, answer.params || {});
  };

  /* A call that breaks counts as one that failed, so nothing stays locked behind it. */
  const tried = async (call) => {
    try {
      return await call();
    } catch {
      return null;
    }
  };

  const NOT_TAKEN = ['empty', 'tooLong', 'refused', 'failed', 'noJob'];
  const ASK_WORDS = { empty: 'talk.empty', tooLong: 'talk.tooLong', refused: 'small.signedOut', failed: 'talk.app.giveFailed' };

  /* The form is locked until the words are sent, and its field is free at once for the next ones. */
  const ask = async (teamId = null) => {
    const field = byId(`${kind}-text`);
    const button = byId(`${kind}-send`);
    const text = field.value;
    if (button.disabled) return;
    button.disabled = true;
    field.value = '';
    replyNode = byId(`${kind}-reply`);
    sentAt = Date.now() - 1;
    replyNode.textContent = '';
    const res = (await tried(() => window.small.ask(text, teamId))) || { outcome: 'failed' };
    button.disabled = false;
    if (NOT_TAKEN.includes(res.outcome)) field.value = [text, field.value].filter(Boolean).join(' ');
    const words = res.key || ASK_WORDS[res.outcome];
    if (words) replyNode.textContent = t(words);
    if (!document.activeElement || document.activeElement === document.body) field.focus();
  };

  const wireTray = () => {
    byId('tray-form').addEventListener('submit', (event) => {
      event.preventDefault();
      ask();
    });
    byId('tray-needs').addEventListener('click', () => window.small.open('needs'));
    byId('tray-open').addEventListener('click', () => window.small.open('team'));
    byId('tray-pause').addEventListener('click', () => window.small.pause());
    byId('tray-carry-on').addEventListener('click', () => window.small.carryOn());
  };

  const wireAsk = () => {
    byId('ask-form').addEventListener('submit', (event) => {
      event.preventDefault();
      ask(byId('ask-to-row').hidden ? null : byId('ask-to').value);
    });
    byId('ask-needs').addEventListener('click', () => window.small.open('needs'));
    byId('ask-everyone').addEventListener('click', async () => {
      replyNode = byId('ask-reply');
      sentAt = Date.now() - 1;
      await window.small.everyone();
    });
    byId('ask-pause').addEventListener('click', () => (state && state.paused ? window.small.carryOn() : window.small.pause()));
    window.small.onOpened(() => {
      byId('ask-reply').textContent = '';
      byId('ask-text').focus();
      byId('ask-text').select();
    });
  };

  const REST_MS = 1000;
  const POPUP_BUTTONS = ['popup-yes', 'popup-change', 'popup-no', 'popup-later', 'popup-look', 'popup-change-send'];

  const wirePopup = () => {
    let resting = 0;
    let sending = false;
    const say = (key) => { byId('popup-message').textContent = key ? t(key) : ''; };
    const paint = () => POPUP_BUTTONS.forEach((id) => { byId(id).disabled = Boolean(resting) || sending; });

    /* A pop-up opens where the last one stood, so for a moment it takes no press that was meant for that one. */
    const rest = () => {
      clearTimeout(resting);
      resting = setTimeout(() => {
        resting = 0;
        paint();
      }, REST_MS);
      paint();
    };

    const failedWords = (res) => {
      if (res.outcome !== 'refused') return res.key || 'needs.failedAnswer';
      return res.code === 'words' ? 'needs.wordsEmpty' : 'needs.notAllowed';
    };

    const send = async (call) => {
      if (resting || sending) return;
      const pressed = document.activeElement;
      sending = true;
      paint();
      const res = (await tried(call)) || {};
      if (['ok', 'taken', 'gone'].includes(res.outcome)) {
        if (res.outcome !== 'ok') say('small.gone');
        window.small.hide();
        return;
      }
      sending = false;
      paint();
      say(failedWords(res));
      if (pressed) pressed.focus();
    };

    byId('popup-yes').addEventListener('click', () => send(() => window.small.answer(proposalId, true)));
    byId('popup-no').addEventListener('click', () => send(() => window.small.answer(proposalId, false)));
    byId('popup-later').addEventListener('click', () => window.small.hide());
    byId('popup-look').addEventListener('click', () => window.small.open('needs'));
    byId('popup-change').addEventListener('click', () => {
      const form = byId('popup-change-form');
      form.hidden = !form.hidden;
      byId('popup-change').setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) byId('popup-words').focus();
    });
    byId('popup-change-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const words = byId('popup-words').value.trim();
      if (!words) {
        say('needs.wordsEmpty');
        byId('popup-words').focus();
        return;
      }
      send(() => window.small.change(proposalId, words));
    });
    window.addEventListener('focus', () => {
      if (resting) rest();
    });
    if (failedBefore) say(failedWords({ outcome: failedBefore }));
    return rest;
  };

  const start = async () => {
    strings = (await window.small.strings()) || {};
    fillStaticText();
    Icons.fill();
    document.body.classList.add(`small--${kind}`);
    byId(`kind-${kind}`).hidden = false;
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') window.small.hide();
    });
    if (kind === 'tray') wireTray();
    if (kind === 'ask') wireAsk();
    if (kind === 'popup') {
      const rest = wirePopup();
      rest();
      state = await window.small.state();
      await renderPopup();
      rest();
      byId('popup-title').focus();
    }
    window.small.onState(render);
    window.small.onTalk(showReply);
    render(await window.small.state());
    if (kind === 'ask') byId('ask-text').focus();
    if (kind === 'tray') byId('tray-title').focus();
  };

  start();
})();
