(() => {
  let strings = {};
  let current = null;
  let view = null;

  const KINDS = ['read', 'files', 'read_apps', 'comment', 'draft', 'tasks', 'send', 'delete'];
  const CHOICES = ['self', 'ask', 'never'];
  const FACE_COLOURS = { lead: 'lead', researcher: 'researcher', planner: 'planner', writer: 'writer', checker: 'checker' };
  const FACE_CYCLE = ['lead', 'researcher', 'planner', 'writer', 'checker'];

  const lookup = (key) => String(key || '').split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), strings);

  const t = (key, params = {}) => {
    const text = lookup(key);
    if (typeof text !== 'string') return '';
    return text.replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined ? match : String(params[name])));
  };

  const byId = (id) => document.getElementById(id);

  const el = (tag, attrs = {}, children = []) => {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([name, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (name === 'text') node.textContent = value;
      else if (name === 'className') node.className = value;
      else node.setAttribute(name, value === true ? '' : String(value));
    });
    children.forEach((child) => child && node.appendChild(child));
    return node;
  };

  const fillStaticText = () => {
    document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => { node.setAttribute('placeholder', t(node.dataset.i18nPlaceholder)); });
    document.querySelectorAll('[data-i18n-label]').forEach((node) => { node.setAttribute('aria-label', t(node.dataset.i18nLabel)); });
    document.querySelectorAll('[data-later]').forEach((node) => {
      const words = t('nav.later', { name: t(node.dataset.later) });
      node.setAttribute('aria-label', words);
      node.setAttribute('title', words);
    });
  };

  const hostOf = (url) => {
    try {
      return new URL(url).host;
    } catch {
      return String(url || '');
    }
  };

  const showMessage = (node, message) => {
    node.textContent = message ? t(message.key, message.params || {}) : '';
    node.hidden = !message;
  };

  const say = (node, key, params) => showMessage(node, key ? { key, params } : null);

  let askingInstall = false;
  let renaming = false;
  let askingStop = false;
  let askingSignOut = false;

  const claudeStatus = (claude) => {
    const found = claude.version ? t('connect.claude.found', { version: claude.version }) : t('connect.claude.foundNoVersion');
    switch (claude.phase) {
      case 'checking': return t('connect.claude.checking');
      case 'notFound': return t('connect.claude.notFound');
      case 'installing': return t('connect.claude.installing');
      case 'signedOut': return `${found} ${t('connect.claude.notSignedIn')}`;
      case 'signingIn': return t('connect.claude.signingIn');
      default: return found;
    }
  };

  const renderClaude = (claude = {}) => {
    const { phase } = claude;
    byId('claude-status').textContent = claudeStatus(claude);
    let error = null;
    if (phase === 'noPlan') error = { key: 'connect.claude.planWords' };
    else if (phase === 'notFound' && claude.installFailed) error = { key: 'connect.claude.installFailed' };
    showMessage(byId('claude-error'), error);
    if (phase !== 'notFound') askingInstall = false;
    byId('install-ask').hidden = !askingInstall;
    byId('claude-install').hidden = phase !== 'notFound' || askingInstall;
    byId('claude-sign-in').hidden = !['signedOut', 'noPlan'].includes(phase);
    byId('claude-recheck').hidden = !['noPlan', 'signingIn'].includes(phase);
    byId('claude-ways').hidden = !['signedOut', 'noPlan'].includes(phase);
    byId('claude-connected').hidden = phase !== 'ready';
    byId('settings-claude').textContent = phase === 'ready' ? t('settings.claudeReady') : claudeStatus(claude);
    byId('settings-claude-sign-in').hidden = !['signedOut', 'noPlan'].includes(phase);
  };

  const timeOf = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const jobsText = (state) => {
    if (state.phase !== 'connected') return t('jobs.signedOut');
    const jobs = state.jobs || {};
    if (jobs.paused) return t('jobs.paused');
    if (jobs.phase === 'working') return t('jobs.working');
    if (jobs.phase === 'notReady') return t('jobs.notReady');
    if (jobs.phase === 'resting' && jobs.restReason === 'folder_missing') return t('jobs.folderMissing');
    if (jobs.phase === 'resting' && jobs.restReason === 'signed_out') return t('jobs.restingSignedOut');
    if (jobs.phase === 'resting') return jobs.restingUntil ? t('jobs.resting', { time: timeOf(jobs.restingUntil) }) : t('jobs.restingNoTime');
    return t('jobs.idle');
  };

  const folderWarning = (folder) => (folder && folder.cloud ? { key: 'folder.cloud', params: { service: t(`folder.${folder.cloud}`) } } : null);

  const folderError = (reason) => (reason ? { key: `folder.${reason}` } : null);

  const renderFolder = (folder = {}) => {
    const short = folder.isDefault ? t('folder.default') : (folder.short || '');
    byId('connect-folder-now').textContent = short ? t('connect.folder.current', { folder: short }) : '';
    byId('connect-folder-choose').textContent = t(folder.isDefault ? 'connect.folder.action' : 'connect.folder.change');
    showMessage(byId('connect-folder-warn'), folderWarning(folder));
    byId('settings-folder').textContent = short;
    showMessage(byId('settings-folder-warn'), folderWarning(folder));
    if (!folder.ok && folder.reason) {
      showMessage(byId('connect-folder-error'), folderError(folder.reason));
      showMessage(byId('settings-folder-error'), folderError(folder.reason));
    }
  };

  const chooseFolder = async (errorNodes) => {
    const picked = await window.agents.chooseFolder();
    if (!picked || picked.canceled) return;
    errorNodes.forEach((id) => showMessage(byId(id), picked.ok ? null : folderError(picked.reason)));
  };

  const renderRename = (state) => {
    const canRename = state.phase === 'connected';
    if (!canRename) renaming = false;
    byId('rename').hidden = renaming || !canRename;
    byId('name-show').hidden = renaming;
    byId('rename-form').hidden = !renaming;
    showMessage(byId('rename-error'), renaming ? state.renameError : null);
  };

  /* Faces: the five team colours by role, otherwise in turn. */
  const colourOf = (agent, index) => FACE_COLOURS[String(agent.role || '').toLowerCase()] || FACE_CYCLE[index % FACE_CYCLE.length];

  const faceNode = (colour, { asleep = false, size = '' } = {}) => el('div', { className: `face face--${colour}${asleep ? ' face--asleep' : ''}${size ? ` face--${size}` : ''}`, 'aria-hidden': 'true' }, [
    el('span', { className: 'eye eye--left' }), el('span', { className: 'eye eye--right' }), el('span', { className: 'smile' }),
  ]);

  const agentList = () => ((current && current.agents && current.agents.list) || []);

  const agentCard = (agent, index, { withChoices }) => {
    const id = String(agent._id);
    const nameId = `agent-${id}-name`;
    const noteId = `agent-${id}-note`;
    const held = agent.heldBack ? t(`agents.heldBack.${agent.heldBack}`) : '';
    const shared = !agent.mine && !agent.on && !agent.heldBack ? t('agents.shared') : '';
    const sw = el('button', {
      className: 'switch switch--night', type: 'button', role: 'switch', 'aria-checked': String(Boolean(agent.on)),
      'aria-label': t('agents.switchLabel', { name: agent.name || '' }), 'aria-describedby': held || shared ? noteId : null, 'data-agent': id,
    }, [el('span', { className: 'switch__knob', 'aria-hidden': 'true' })]);
    sw.addEventListener('click', async () => {
      sw.disabled = true;
      const switched = await window.agents.switchAgent(id, !agent.on);
      sw.disabled = false;
      if (!switched || !switched.ok) say(byId(`agent-${id}-error`), 'agents.switchFailed');
    });
    const children = [
      faceNode(colourOf(agent, index), { asleep: !agent.on || Boolean(agent.heldBack) }),
      el('h2', { className: 'agent__name', id: nameId, text: agent.name || '' }),
      el('p', { className: 'agent__line', text: agent.description || t('agents.noDescription') }),
      el('div', { className: 'agent__switch' }, [sw, el('span', { className: 'agent__state', 'aria-hidden': 'true', text: t(agent.on ? 'agents.on' : 'agents.off') })]),
      held || shared ? el('p', { className: 'agent__note', id: noteId, text: held || shared }) : null,
      el('p', { className: 'agent__error', id: `agent-${id}-error`, role: 'alert', hidden: true }),
    ];
    if (withChoices && agent.mine && agent.heldBack !== 'deleted') {
      const more = el('button', { className: 'btn btn--night btn--small', type: 'button', 'aria-label': t('agents.mayDoLabel', { name: agent.name || '' }), text: t('agents.mayDo') });
      more.addEventListener('click', () => openAgent(id));
      children.push(more);
    }
    return el('li', { className: 'agent' }, children);
  };

  const renderGrid = (gridId, statusId, { withChoices }) => {
    const grid = byId(gridId);
    const agents = current.agents || { phase: 'idle', list: [] };
    const key = JSON.stringify(agents.list);
    if (grid.dataset.key !== key) {
      grid.dataset.key = key;
      const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.agent : null;
      grid.replaceChildren(...agents.list.map((agent, index) => agentCard(agent, index, { withChoices })));
      if (focused) {
        const again = grid.querySelector(`[data-agent="${focused}"]`);
        if (again) again.focus();
      }
    }
    let status = '';
    if (agents.phase === 'loading') status = t('agents.loading');
    else if (agents.phase === 'failed') status = t('agents.failed');
    else if (agents.phase === 'ok' && !agents.list.length) status = t('agents.none');
    byId(statusId).textContent = status;
    return agents;
  };

  const renderMeet = () => {
    renderGrid('meet-grid', 'meet-status', { withChoices: false });
    const count = agentList().filter((agent) => agent.on && !agent.heldBack).length;
    let body = t('agents.meetBody', { count });
    if (count === 1) body = t('agents.meetBodyOne');
    if (count === 0) body = t('agents.meetBodyNone');
    byId('meet-body').textContent = body;
  };

  const workText = (jobs) => {
    if (jobs.paused) return t('work.paused');
    if (jobs.phase === 'working') return jobs.agentName ? t('work.working', { name: jobs.agentName }) : t('work.workingNoName');
    return jobsText(current);
  };

  const fileList = (titleKey, files) => (files.length ? el('div', {}, [
    el('h3', { className: 'summary__sub', text: t(titleKey) }),
    el('ul', { className: 'summary__list' }, files.map((file) => el('li', { text: file }))),
  ]) : null);

  const renderStopSummary = (stop) => {
    const box = byId('stop-summary');
    box.hidden = !stop;
    if (!stop) return;
    const name = stop.agentName;
    let title = t('work.stoppedNoName');
    if (name) title = t(stop.by === 'you' ? 'work.stoppedByYou' : 'work.stoppedInAlianHub', { name });
    byId('stop-summary-title').textContent = title;
    const made = stop.made || [];
    const changed = stop.changed || [];
    byId('stop-summary-files').replaceChildren(...(made.length || changed.length
      ? [fileList('work.made', made), fileList('work.changed', changed)].filter(Boolean)
      : [el('p', { text: t('work.noFiles') })]));
    const notDone = (stop.notDone || []).map((item) => {
      if (item.kind === 'answer') return t('work.notDoneAnswer');
      return item.text ? t('work.notDoneHelper', { helper: item.helper, text: item.text }) : t('work.notDoneHelperNoText', { helper: item.helper });
    });
    byId('stop-summary-not-done').replaceChildren(...(notDone.length ? [
      el('h3', { className: 'summary__sub', text: t('work.notDone') }),
      el('ul', { className: 'summary__list' }, notDone.map((text) => el('li', { text }))),
    ] : []));
  };

  let shownStopAt = null;

  const renderAgentsPage = () => {
    const agents = renderGrid('agents-grid', 'agents-status', { withChoices: true });
    byId('agents-retry').hidden = agents.phase !== 'failed';
    const jobs = current.jobs || {};
    const connected = current.phase === 'connected';
    byId('work-status').textContent = workText(jobs);
    byId('work-pause').hidden = Boolean(jobs.paused) || !connected;
    byId('work-carry-on').hidden = !jobs.paused || !connected;
    const canStop = connected && Boolean(jobs.runId) && (jobs.phase === 'working' || jobs.phase === 'resting');
    if (!canStop) askingStop = false;
    byId('work-stop').hidden = !canStop || askingStop;
    byId('stop-ask').hidden = !askingStop;
    byId('work-folder').hidden = !(jobs.phase === 'resting' && jobs.restReason === 'folder_missing');
    renderStopSummary(jobs.lastStop);
    if (jobs.lastStop && jobs.lastStop.at !== shownStopAt && view === 'agents') {
      shownStopAt = jobs.lastStop.at;
      byId('stop-summary').focus();
    }
  };

  /* Screen 11: one agent's choices. Only changed rows are sent; the server decides what is allowed. */
  let agentId = null;
  let loadedChoices = null;
  let picked = {};

  const choiceCounts = () => {
    const rows = (loadedChoices && loadedChoices.kinds) || [];
    const value = (row) => (row.locked ? 'never' : picked[row.kind] || row.choice);
    return {
      self: rows.filter((row) => value(row) === 'self').length,
      ask: rows.filter((row) => value(row) === 'ask').length,
    };
  };

  const renderAgentHero = () => {
    const agents = agentList();
    const index = agents.findIndex((agent) => String(agent._id) === agentId);
    const agent = agents[index] || { name: loadedChoices ? loadedChoices.agentName : '' };
    const colour = colourOf(agent, Math.max(index, 0));
    byId('agent-face').className = `face face--big face--${colour}`;
    byId('agent-name').textContent = agent.name || '';
    byId('choices-title').textContent = t('choices.title', { name: agent.name || '' });
    byId('agent-summary').textContent = loadedChoices ? t('choices.summary', choiceCounts()) : '';
    byId('agent-tabs').replaceChildren(...agents.filter((a) => a.mine && a.heldBack !== 'deleted').map((a) => {
      const tab = el('button', {
        className: `face-tab${String(a._id) === agentId ? ' face-tab--on' : ''}`, type: 'button',
        'aria-label': t('agents.mayDoLabel', { name: a.name || '' }), 'aria-pressed': String(String(a._id) === agentId),
      }, [faceNode(colourOf(a, agents.indexOf(a)), { size: 'tiny' })]);
      tab.addEventListener('click', () => openAgent(String(a._id)));
      return tab;
    }));
  };

  const folderWords = () => {
    const folder = (current && current.folder) || {};
    return folder.isDefault ? t('folder.default') : (folder.short || '');
  };

  const choiceRow = (row) => {
    const titleId = `kind-${row.kind}-title`;
    const bodyId = `kind-${row.kind}-body`;
    const body = row.locked
      ? t(`choices.locked.${row.lockedReason}`) || row.lockedWords || ''
      : t(`choices.kinds.${row.kind}.body`, { folder: folderWords() });
    const text = el('div', { className: 'choice__text' }, [
      el('span', { className: 'choice__title', id: titleId, text: t(`choices.kinds.${row.kind}.title`) }),
      el('span', { className: 'choice__body', id: bodyId, text: body }),
    ]);
    if (row.locked) {
      return el('div', { className: 'choice' }, [text, el('span', { className: 'choice__locked', 'aria-describedby': bodyId }, [
        el('span', { className: 'lock', 'aria-hidden': 'true' }), el('span', { text: t('choices.alwaysOff') }),
      ])]);
    }
    const value = picked[row.kind] || row.choice;
    const group = el('div', { className: 'seg', role: 'radiogroup', 'aria-labelledby': titleId, 'aria-describedby': bodyId },
      CHOICES.map((choice) => {
        const input = el('input', { type: 'radio', name: `kind-${row.kind}`, value: choice, checked: value === choice });
        input.checked = value === choice;
        input.addEventListener('change', () => {
          picked[row.kind] = choice;
          byId('choices-message').hidden = true;
          renderAgentHero();
        });
        return el('label', { className: `seg__option seg__option--${choice}` }, [input, el('span', { text: t(`choices.${choice}`) })]);
      }));
    return el('div', { className: 'choice' }, [text, group]);
  };

  const renderChoices = () => {
    const rows = (loadedChoices && loadedChoices.kinds) || [];
    const ordered = KINDS.map((kind) => rows.find((row) => row.kind === kind)).filter(Boolean);
    byId('choices-rows').replaceChildren(...ordered.map(choiceRow));
    byId('choices-form').hidden = !ordered.length;
    renderAgentHero();
  };

  const openAgent = async (id) => {
    agentId = id;
    loadedChoices = null;
    picked = {};
    show('agent');
    byId('choices-form').hidden = true;
    byId('choices-message').hidden = true;
    byId('choices-status').textContent = t('choices.loading');
    renderAgentHero();
    byId('choices-title').focus();
    const answer = await window.agents.choices(id);
    if (agentId !== id) return;
    byId('choices-status').textContent = '';
    if (answer && answer.outcome === 'ok' && answer.choices) {
      loadedChoices = answer.choices;
      renderChoices();
    } else {
      say(byId('choices-message'), answer && answer.outcome === 'refused' ? 'choices.notOwner' : 'choices.loadFailed');
      renderAgentHero();
    }
  };

  const afterSave = (answer) => {
    if (answer && answer.outcome === 'ok' && answer.choices) {
      loadedChoices = answer.choices;
      picked = {};
      renderChoices();
      say(byId('choices-message'), 'choices.saved');
    } else {
      say(byId('choices-message'), 'choices.saveFailed');
    }
  };

  const saveChoices = async () => {
    const rows = (loadedChoices && loadedChoices.kinds) || [];
    const changed = Object.fromEntries(Object.entries(picked).filter(([kind, choice]) => {
      const row = rows.find((r) => r.kind === kind);
      return row && !row.locked && row.choice !== choice;
    }));
    if (!Object.keys(changed).length) return say(byId('choices-message'), 'choices.saved');
    return afterSave(await window.agents.saveChoices(agentId, changed));
  };

  /* Settings: earlier versions and the support file. */
  const dayWords = (day) => {
    const [y, m, d] = String(day).split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString([], { day: 'numeric', month: 'short' });
  };

  const renderCopies = async () => {
    const list = await window.agents.copies();
    const items = (Array.isArray(list) ? list : []).slice(0, 50);
    if (!items.length) {
      byId('copies-list').replaceChildren(el('li', { className: 'row__body', text: t('settings.copiesNone') }));
      return;
    }
    byId('copies-list').replaceChildren(...items.map((copy) => {
      const day = dayWords(copy.day);
      const back = el('button', { className: 'btn btn--outline btn--small', type: 'button', 'aria-label': t('settings.putBackLabel', { file: copy.file, day }), text: t('settings.putBack') });
      back.addEventListener('click', async () => {
        const restored = await window.agents.restoreCopy(copy.id);
        say(byId('copies-message'), restored && restored.ok ? 'settings.putBackDone' : 'settings.putBackFailed', { file: copy.file });
        renderCopies();
      });
      return el('li', { className: 'copy' }, [
        el('div', { className: 'row__text' }, [
          el('span', { className: 'copy__file', text: copy.file }),
          el('span', { className: 'row__body', text: t('settings.copyWhen', { day, time: timeOf(copy.at) }) }),
        ]),
        back,
      ]);
    }));
  };

  const renderSettings = (state) => {
    const workspace = state.workspaceName || hostOf(state.workspace);
    const sww = byId('start-with-windows');
    sww.setAttribute('aria-checked', String(Boolean(state.startWithWindows)));
    byId('sww-body').textContent = t(state.startWithWindowsApplies ? 'computer.startWithWindowsBody' : 'computer.startWithWindowsDev');
    byId('computer-name').textContent = state.computerName || '';
    renderRename(state);
    byId('jobs-status').textContent = jobsText(state);
    const signedIn = state.phase === 'connected';
    if (!signedIn) askingSignOut = false;
    byId('account').textContent = signedIn ? t('computer.signedInTo', { workspace }) : t('computer.notSignedIn');
    byId('sign-out').hidden = !signedIn || askingSignOut;
    byId('sign-out-ask').hidden = !askingSignOut;
    byId('version').textContent = t('computer.version', { version: state.version });
    const signingKey = { signed: 'computer.signedBuild', unsigned: 'computer.unsignedBuild', development: 'computer.developmentBuild' }[state.signing];
    byId('signing').textContent = signingKey ? t(signingKey) : '';
  };

  const setupView = (state) => {
    if (state.phase !== 'connected') return 'connect';
    if (!state.setupDone) return view === 'meet' ? 'meet' : 'connect';
    return null;
  };

  const PAGES = { agents: 'page-agents', agent: 'page-agent', settings: 'page-settings' };

  const show = (next) => {
    view = next;
    byId('view-connect').hidden = next !== 'connect';
    byId('view-meet').hidden = next !== 'meet';
    byId('view-shell').hidden = !PAGES[next];
    Object.entries(PAGES).forEach(([name, id]) => { byId(id).hidden = name !== next; });
    document.querySelectorAll('[data-go]').forEach((node) => {
      const here = node.dataset.go === next || (node.dataset.go === 'agents' && next === 'agent');
      if (here) node.setAttribute('aria-current', 'page');
      else node.removeAttribute('aria-current');
    });
    if (next === 'settings') renderCopies();
    if (current) render(current);
  };

  const go = (next) => {
    show(next);
    const heading = { agents: 'agents-title', settings: 'settings-title', meet: 'meet-title' }[next];
    if (heading) byId(heading).focus();
  };

  const render = (state) => {
    const previousPhase = current && current.phase;
    current = state;
    const forced = setupView(state);
    if (forced && forced !== view) return show(forced);
    if (!forced && (!view || view === 'connect' || view === 'meet')) return show('agents');

    document.querySelectorAll('[data-when]').forEach((node) => { node.hidden = node.dataset.when !== state.phase; });
    const workspace = state.workspaceName || hostOf(state.workspace);
    byId('connected-to').textContent = t('connect.alianhub.connectedTo', { workspace });
    showMessage(byId('connect-error'), state.error);
    showMessage(byId('connect-notice'), state.notice);
    if (state.workspace && !byId('workspace').value) byId('workspace').value = state.workspace;
    renderClaude(state.claude);
    renderFolder(state.folder);
    const claudeReady = state.claude && state.claude.phase === 'ready';
    byId('connect-next').hidden = !(state.phase === 'connected' && claudeReady && state.folder && state.folder.ok);

    if (view === 'meet') renderMeet();
    if (view === 'agents') renderAgentsPage();
    if (view === 'agent') renderAgentHero();
    renderSettings(state);

    if (previousPhase && previousPhase !== state.phase && view === 'connect') {
      if (state.phase === 'signedOut') byId('workspace').focus();
      if (state.phase === 'waiting') byId('reopen').focus();
    }
    return undefined;
  };

  const on = (id, handler) => byId(id).addEventListener('click', handler);

  const wire = () => {
    byId('connect-form').addEventListener('submit', (event) => {
      event.preventDefault();
      window.agents.connect(byId('workspace').value);
    });
    on('reopen', () => window.agents.reopenSignIn());
    on('cancel', () => window.agents.cancelSignIn());
    on('claude-install', () => {
      askingInstall = true;
      renderClaude(current.claude);
      byId('install-yes').focus();
    });
    on('install-yes', () => {
      askingInstall = false;
      window.agents.claudeInstall(true);
    });
    on('install-no', () => {
      askingInstall = false;
      renderClaude(current.claude);
      byId('claude-install').focus();
    });
    on('claude-sign-in', () => window.agents.claudeSignIn('claude'));
    on('settings-claude-sign-in', () => window.agents.claudeSignIn('claude'));
    on('way-console', () => window.agents.claudeSignIn('console'));
    on('way-sso', () => window.agents.claudeSignIn('sso'));
    on('claude-recheck', () => window.agents.claudeCheck());
    on('connect-folder-choose', () => chooseFolder(['connect-folder-error']));
    on('settings-folder-change', () => chooseFolder(['settings-folder-error']));
    on('work-folder-choose', () => chooseFolder([]));
    on('connect-next', () => go('meet'));
    on('meet-start', async () => {
      await window.agents.finishSetup();
      go('agents');
    });

    document.querySelectorAll('[data-go]').forEach((node) => node.addEventListener('click', () => go(node.dataset.go)));

    on('agents-retry', () => window.agents.refreshAgents());
    on('work-pause', async () => {
      await window.agents.pause();
      byId('work-carry-on').focus();
    });
    on('work-carry-on', async () => {
      await window.agents.carryOn();
      byId('work-pause').focus();
    });
    on('work-stop', () => {
      askingStop = true;
      renderAgentsPage();
      byId('stop-no').focus();
    });
    on('stop-no', () => {
      askingStop = false;
      renderAgentsPage();
      if (!byId('work-stop').hidden) byId('work-stop').focus();
    });
    on('stop-yes', async () => {
      askingStop = false;
      renderAgentsPage();
      await window.agents.stopJob();
    });
    on('stop-summary-close', async () => {
      await window.agents.forgetStop();
      byId('agents-title').focus();
    });

    byId('choices-form').addEventListener('submit', (event) => {
      event.preventDefault();
      saveChoices();
    });
    on('choices-ask-all', async () => afterSave(await window.agents.askAboutEverything(agentId)));

    on('rename', () => {
      renaming = true;
      byId('rename-field').value = (current && current.computerName) || '';
      renderRename(current);
      byId('rename-field').focus();
    });
    on('rename-cancel', () => {
      renaming = false;
      renderRename(current);
      byId('rename').focus();
    });
    byId('rename-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      await window.agents.renameComputer(byId('rename-field').value);
      if (current && !current.renameError) {
        renaming = false;
        renderRename(current);
        byId('rename').focus();
      }
    });
    on('start-with-windows', () => window.agents.setStartWithWindows(!(current && current.startWithWindows)));

    on('sign-out', () => {
      askingSignOut = true;
      byId('sign-out-delete').checked = false;
      renderSettings(current);
      byId('sign-out-no').focus();
    });
    on('sign-out-no', () => {
      askingSignOut = false;
      renderSettings(current);
      byId('sign-out').focus();
    });
    on('sign-out-yes', () => {
      askingSignOut = false;
      window.agents.signOut(byId('sign-out-delete').checked);
    });

    on('support-make', async () => {
      const text = await window.agents.buildSupportFile();
      byId('support-text').textContent = text || '';
      byId('support-view').hidden = false;
      byId('support-message').hidden = true;
      byId('support-text').focus();
    });
    on('support-close', () => {
      byId('support-view').hidden = true;
      byId('support-make').focus();
    });
    on('support-save', async () => {
      const saved = await window.agents.saveSupportFile();
      if (!saved || saved.canceled) return;
      say(byId('support-message'), saved.ok ? 'settings.supportSaved' : 'settings.supportFailed');
      if (saved.ok) byId('support-view').hidden = true;
    });

    document.querySelectorAll('[aria-disabled="true"]').forEach((node) => node.addEventListener('click', (event) => event.preventDefault()));
  };

  const start = async () => {
    strings = await window.agents.strings();
    document.documentElement.lang = 'en';
    fillStaticText();
    wire();
    window.agents.onState(render);
    render(await window.agents.state());
  };

  start();
})();
