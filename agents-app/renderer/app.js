(() => {
  const { TeamView, Faces, WaitView, Pages, Setup, Icons, ChatText, ReadyTeams, MasterRules, Connectors, Skills } = window;
  let strings = {};
  let current = null;
  let view = null;

  const KINDS = ['read', 'files', 'read_apps', 'comment', 'draft', 'tasks', 'send', 'delete'];
  const CHOICES = ['self', 'ask', 'never'];

  const lookup = (key) => String(key || '').split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), strings);

  const yesKey = (kind) => (typeof kind === 'string' && typeof lookup(`needs.yesBy.${kind}`) === 'string' ? `needs.yesBy.${kind}` : 'needs.yes');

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

  /* A call that breaks counts as one that failed, so nothing stays locked behind it. */
  const tried = async (call) => {
    try {
      return await call();
    } catch {
      return null;
    }
  };

  const focusLost = () => !document.activeElement || document.activeElement === document.body;

  /* A redraw puts focus back on the same control, so the keyboard stays where it was; `otherwise` is the one to use when that control is gone.
     Nodes that are used again come from a function, because moving the focused one already takes its focus away. */
  const redrawKeepingFocus = (container, nodes, otherwise = '') => {
    const active = document.activeElement;
    const inside = Boolean(active) && active !== container && container.contains(active);
    const mark = inside ? active.getAttribute('data-focus') : null;
    container.replaceChildren(...(typeof nodes === 'function' ? nodes() : nodes).filter(Boolean));
    if (!inside) return;
    const marked = (name) => (name ? container.querySelector(`[data-focus="${name}"]`) : null);
    const same = container.contains(active) ? active : marked(mark);
    const again = same || marked(otherwise);
    if (again) again.focus({ preventScroll: Boolean(same) });
  };

  let askingInstall = false;
  let claudeAsking = null;
  let renaming = false;
  let askingStop = false;
  let askingSignOut = false;

  const claudeStatus = (claude) => {
    const found = claude.version ? t('connect.claude.found', { version: claude.version }) : t('connect.claude.foundNoVersion');
    switch (claude.phase) {
      case 'checking': return t('connect.claude.checking');
      case 'notFound': return t('connect.claude.notFound');
      case 'tooOld': return t('connect.claude.tooOld', { version: claude.version });
      case 'installing': return t('connect.claude.installing');
      case 'signedOut': return `${found} ${t('connect.claude.notSignedIn')}`;
      case 'signingIn': return t('connect.claude.signingIn');
      default: return found;
    }
  };

  const renderClaude = (claude = {}) => {
    const { phase } = claude;
    const toInstall = ['notFound', 'tooOld'].includes(phase);
    byId('claude-status').textContent = claudeStatus(claude);
    let error = null;
    if (phase === 'noPlan') error = { key: 'connect.claude.planWords' };
    else if (toInstall && claude.installFailed) error = { key: 'connect.claude.installFailed' };
    showMessage(byId('claude-error'), error);
    if (!toInstall) askingInstall = false;
    byId('install-ask').hidden = !askingInstall;
    byId('claude-install').hidden = !toInstall || askingInstall;
    byId('claude-install').textContent = t(phase === 'tooOld' ? 'connect.claude.update' : 'connect.claude.install');
    byId('claude-sign-in').hidden = !['signedOut', 'noPlan'].includes(phase);
    byId('claude-recheck').hidden = !['noPlan', 'signingIn'].includes(phase);
    byId('claude-ways').hidden = !['signedOut', 'noPlan'].includes(phase);
    byId('claude-connected').hidden = phase !== 'ready';
    renderClaudeRow(claude);
  };

  /* Settings › Claude: where you stand, and the one thing to press for it. */
  const CLAUDE_ROW = Object.freeze({
    checking: { body: 'connect.claude.checking' },
    installing: { body: 'connect.claude.installing' },
    notFound: { body: 'settings.claudeMissing', button: 'settings.claudeInstall', ask: 'install' },
    tooOld: { body: 'settings.claudeTooOld', button: 'settings.claudeUpdate', ask: 'install' },
    signedOut: { body: 'settings.claudeSignedOut', button: 'settings.claudeSignIn', main: true, run: () => window.agents.claudeSignIn('claude') },
    signingIn: { body: 'settings.claudeSigningIn', button: 'settings.claudeCheckAgain', run: () => window.agents.claudeCheck() },
    noPlan: { body: 'settings.claudeNoPlan', button: 'settings.claudeOtherAccount', run: () => window.agents.claudeSignIn('claude') },
    ready: { button: 'settings.claudeSignOut', ask: 'signOut' },
  });
  const CLAUDE_ASKS = Object.freeze({
    install: { text: 'connect.claude.installAsk', yes: 'connect.claude.installYes', no: 'connect.claude.installNo', danger: false, run: () => window.agents.claudeInstall(true) },
    signOut: { text: 'settings.claudeSignOutAsk', yes: 'settings.claudeSignOutYes', no: 'settings.claudeSignOutNo', danger: true, run: () => window.agents.claudeSignOut() },
  });

  const claudeRowBody = (claude, row) => {
    if (claude.phase === 'ready' && claude.paidBy === 'key') return t('settings.claudeReadyKey');
    if (claude.phase === 'ready') return claude.plan ? t('settings.claudeReadyPlan', { plan: claude.plan }) : t('settings.claudeReady');
    if (row.ask === 'install' && claude.installFailed) return t('connect.claude.installFailed');
    return t(row.body, { version: claude.version });
  };

  const renderClaudeRow = (claude = {}) => {
    const row = CLAUDE_ROW[claude.phase] || CLAUDE_ROW.checking;
    if (claudeAsking && row.ask !== claudeAsking) claudeAsking = null;
    byId('settings-claude').textContent = claudeRowBody(claude, row);
    say(byId('settings-claude-error'), claude.phase === 'ready' && claude.signOutFailed ? 'settings.claudeSignOutFailed' : null);
    const action = byId('settings-claude-action');
    action.hidden = !row.button || Boolean(claudeAsking);
    action.textContent = row.button ? t(row.button) : '';
    action.className = row.main ? 'btn btn--primary' : 'btn';
    const ask = claudeAsking ? CLAUDE_ASKS[claudeAsking] : null;
    byId('claude-ask').hidden = !ask;
    if (!ask) return;
    byId('claude-ask-text').textContent = t(ask.text);
    byId('claude-ask-yes').textContent = t(ask.yes);
    byId('claude-ask-yes').className = ask.danger ? 'btn btn--danger' : 'btn btn--primary';
    byId('claude-ask-no').textContent = t(ask.no);
  };

  const timeOf = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  const jobsText = (state) => {
    if (state.phase !== 'connected') return t('jobs.signedOut');
    const jobs = state.jobs || {};
    if (jobs.paused) return t('jobs.paused');
    if (jobs.phase === 'working') return t('jobs.working');
    if (jobs.phase === 'notReady') return t(state.claude && state.claude.phase === 'tooOld' ? 'jobs.notReadyOld' : 'jobs.notReady');
    if (jobs.trouble === 'personal_off') return t('jobs.restingPersonal');
    if (jobs.trouble === 'ai_off') return t('jobs.restingAi');
    if (jobs.phase === 'resting' && jobs.restReason === 'folder_missing') return t('jobs.folderMissing');
    if (jobs.phase === 'resting' && jobs.restReason === 'signed_out') return t('jobs.restingSignedOut');
    if (jobs.phase === 'resting' && jobs.restReason === 'offline') return t('jobs.restingOffline');
    if (jobs.phase === 'resting' && jobs.restReason === 'server_down') return t('jobs.restingServer');
    if (jobs.phase === 'resting' && jobs.restReason === 'asleep') return t('jobs.restingAsleep');
    if (jobs.phase === 'resting' && jobs.restReason === 'claude_signed_out') return t('jobs.restingClaude');
    if (jobs.phase === 'resting') return jobs.restingUntil ? t('jobs.resting', { time: WaitView.clock(jobs.restingUntil) }) : t('jobs.restingNoTime');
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

  /* AlianHub rarely sets an agent's own role, so an agent that leads one of your teams is a lead in every list too. */
  const teamLeads = () => teamList().flatMap((team) => (team.agents || []).filter((member) => member.role === 'lead').concat(team.leadId ? [{ _id: team.leadId }] : []));

  const isLeadAgent = (agent) => {
    if (String((agent && agent.role) || '').toLowerCase() === 'lead') return true;
    const id = idOf(agent);
    return Boolean(id) && teamLeads().some((member) => idOf(member) === id);
  };

  const isLeadName = (name) => Boolean(name) && (agentList().some((agent) => agent.name === name && isLeadAgent(agent)) || teamLeads().some((member) => member.name === name));

  /* A screen that only has a name still draws a lead in the lead's blue. */
  const avatarNode = (name, { lead = false, size = '', icon = '', tone = '', mood = 'ready', live = false, look = null, wake = 0 } = {}) => {
    if (!icon) return Faces.node(document, name, { lead: lead || isLeadName(name), size, mood, off: tone === 'off', live, look, wake });
    const node = el('span', { className: `avatar${lead ? ' avatar--lead' : ''}${tone ? ` avatar--${tone}` : ''}${size ? ` avatar--${size}` : ''}`, 'aria-hidden': 'true' });
    node.appendChild(Icons.icon(icon));
    return node;
  };

  const TONES = { work: 'pill--work', ask: 'pill--ask' };

  const statusParts = () => {
    const icon = Icons.icon('point');
    const word = el('span');
    return { node: el('span', { className: 'pill' }, [icon, word]), icon, word };
  };

  const paintStatus = (parts, mood) => {
    const look = TeamView.MOOD_LOOK[mood] || TeamView.MOOD_LOOK.ready;
    parts.node.className = `pill${TONES[look.tone] ? ` ${TONES[look.tone]}` : ''}`;
    if (parts.icon.dataset.icon !== look.icon) Icons.draw(parts.icon, look.icon);
    parts.word.textContent = t(`team.moods.${mood}`);
  };

  const statusNode = (mood) => {
    const parts = statusParts();
    paintStatus(parts, mood);
    return parts.node;
  };

  const agentList = () => ((current && current.agents && current.agents.list) || []);

  const skillsOn = (agent) => (agent && Array.isArray(agent.skills) ? agent.skills : []).filter((skill) => skill && skill.enabled !== false);

  const skillWords = (skills) => {
    if (!skills.length) return t('agents.skillsNone');
    const names = skills.map((skill) => skill.name || skill.key).join(', ');
    return t(skills.length === 1 ? 'agents.skillsOne' : 'agents.skillsMany', { count: skills.length, names });
  };

  const abilityLine = (agent) => {
    const skills = skillWords(skillsOn(agent));
    return agent.roleName ? t('agents.roleAndSkills', { role: agent.roleName, skills }) : skills;
  };

  const agentCard = (agent, index, { withChoices }) => {
    const id = String(agent._id);
    const nameId = `agent-${id}-name`;
    const noteId = `agent-${id}-note`;
    const held = agent.heldBack ? t(`agents.heldBack.${agent.heldBack}`) : '';
    const shared = !agent.mine && !agent.on && !agent.heldBack ? t('agents.shared') : '';
    const sw = el('button', {
      className: 'switch', type: 'button', role: 'switch', 'aria-checked': String(Boolean(agent.on)),
      'aria-label': t('agents.switchLabel', { name: agent.name || '' }), 'aria-describedby': held || shared ? noteId : null, 'data-focus': `switch-${id}`,
    }, [el('span', { className: 'switch__knob', 'aria-hidden': 'true' })]);
    sw.addEventListener('click', async () => {
      if (sw.hasAttribute('aria-disabled')) return;
      sw.setAttribute('aria-disabled', 'true');
      const switched = await window.agents.switchAgent(id, !agent.on);
      sw.removeAttribute('aria-disabled');
      if (!switched || !switched.ok) say(byId(`agent-${id}-error`), 'agents.switchFailed');
    });
    const children = [
      avatarNode(agent.name, { lead: isLeadAgent(agent), tone: !agent.on || agent.heldBack ? 'off' : '' }),
      el('div', { className: 'agent__text' }, [
        el('h2', { className: 'agent__name', id: nameId, text: agent.name || '' }),
        el('p', { className: 'agent__line', text: agent.description || t('agents.noDescription') }),
        el('p', { className: 'agent__skills', text: abilityLine(agent) }),
        held || shared ? el('p', { className: 'agent__note', id: noteId, text: held || shared }) : null,
        el('p', { className: 'agent__error', id: `agent-${id}-error`, role: 'alert', hidden: true }),
      ]),
      el('div', { className: 'agent__switch' }, [sw, el('span', { className: 'agent__state', 'aria-hidden': 'true', text: t(agent.on ? 'agents.on' : 'agents.off') })]),
    ];
    if (withChoices && agent.mine && agent.heldBack !== 'deleted') {
      const more = el('button', { className: 'btn btn--small', type: 'button', 'data-focus': `more-${id}`, 'aria-label': t('agents.mayDoLabel', { name: agent.name || '' }), text: t('agents.mayDo') });
      more.addEventListener('click', () => openAgent(id));
      children.push(more);
    }
    return el('li', { className: 'agent' }, children);
  };

  const renderGrid = (gridId, statusId, { withChoices }) => {
    const grid = byId(gridId);
    const agents = current.agents || { phase: 'idle', list: [] };
    const key = JSON.stringify([agents.list, agents.list.map((agent) => isLeadAgent(agent) || isLeadName(agent.name))]);
    if (grid.dataset.key !== key) {
      grid.dataset.key = key;
      redrawKeepingFocus(grid, agents.list.map((agent, index) => agentCard(agent, index, { withChoices })));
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
    renderStopSummary(jobs.lastStop);
    const wait = renderWait(byId('wait-panel'), 'wait');
    if (!wait || wait.action !== 'folder') say(byId('wait-error'), null);
    byId('give-button').classList.toggle('btn--primary', !wait);
    renderLastEnd(jobs.lastEnd);
    renderTeams();
    if (jobs.lastStop && jobs.lastStop.at !== shownStopAt && view === 'agents') {
      shownStopAt = jobs.lastStop.at;
      byId('stop-summary').focus();
    }
  };

  /* One agent's choices. Only changed rows are sent; the server decides what is allowed. */
  let agentId = null;
  let loadedChoices = null;
  let picked = {};
  const choicesSaving = new Set();
  const choicesNotSaved = new Map();

  const choiceCounts = () => {
    const rows = (loadedChoices && loadedChoices.kinds) || [];
    const value = (row) => (row.locked ? 'never' : picked[row.kind] || row.choice);
    return {
      self: countOf('choices.things', rows.filter((row) => value(row) === 'self').length, true),
      ask: countOf('choices.things', rows.filter((row) => value(row) === 'ask').length, true),
    };
  };

  const renderAgentHero = () => {
    const agents = agentList();
    const index = agents.findIndex((agent) => String(agent._id) === agentId);
    const agent = agents[index] || { name: loadedChoices ? loadedChoices.agentName : '' };
    byId('agent-face').replaceChildren(avatarNode(agent.name, { lead: isLeadAgent(agent), size: 'xl' }));
    byId('agent-name').textContent = agent.name || '';
    byId('choices-title').textContent = t('choices.title', { name: agent.name || '' });
    byId('agent-summary').textContent = loadedChoices ? t('choices.summary', choiceCounts()) : '';
    byId('agent-role').textContent = agent.roleName || '';
    byId('agent-role').hidden = !agent.roleName;
    byId('agent-about').textContent = agent.description || '';
    byId('agent-about').hidden = !agent.description;
    byId('agent-edit').hidden = !agent.mayEdit || Boolean(editing);
    byId('agent-edit').setAttribute('aria-label', t('agent.editLabel', { name: agent.name || '' }));
    byId('agent-alianhub').hidden = !agent._id;
    byId('agent-alianhub').setAttribute('aria-label', t('agent.openInAlianHubLabel', { name: agent.name || '' }));
    const who = !agent.mayEdit && agent.editBlock ? t(`agent.whoEdits.${agent.editBlock}`, { name: agent.name || '' }) : '';
    byId('agent-edit-who').textContent = who;
    byId('agent-edit-who').hidden = !who;
    renderAgentSkills(agent);
    ['choices-save', 'choices-ask-all'].forEach((id) => { byId(id).disabled = choicesSaving.has(agentId); });
    redrawKeepingFocus(byId('agent-tabs'), agents.filter((a) => a.mine && a.heldBack !== 'deleted').map((a) => {
      const tab = el('button', {
        className: `agent-tab${String(a._id) === agentId ? ' agent-tab--on' : ''}`, type: 'button', 'data-focus': `tab-${a._id}`,
        'aria-label': t('agents.mayDoLabel', { name: a.name || '' }), 'aria-pressed': String(String(a._id) === agentId),
      }, [avatarNode(a.name, { lead: isLeadAgent(a), size: 'sm' }), el('span', { className: 'agent-tab__name', text: a.name || '' })]);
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
        Icons.icon('lock'), el('span', { text: t('choices.alwaysOff') }),
      ])]);
    }
    const value = picked[row.kind] || row.choice;
    const group = el('div', { className: 'seg', role: 'radiogroup', 'aria-labelledby': titleId, 'aria-describedby': bodyId },
      CHOICES.map((choice) => {
        const input = el('input', { type: 'radio', name: `kind-${row.kind}`, value: choice, checked: value === choice });
        input.checked = value === choice;
        input.disabled = choicesSaving.has(agentId);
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
    if (editing) closeEdit({ keep: true });
    byId('agent-message').hidden = true;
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
      picked = { ...choicesNotSaved.get(id), ...picked };
      renderChoices();
      if (choicesNotSaved.delete(id)) say(byId('choices-message'), 'choices.saveFailed');
    } else {
      say(byId('choices-message'), answer && answer.outcome === 'refused' ? 'choices.notOwner' : 'choices.loadFailed');
      renderAgentHero();
    }
  };

  /* The answer belongs to the agent it was sent for: another agent's page that is open by then stays as it is, and choices that weren't saved come back when this agent's page opens again. */
  const sendChoices = async (buttonId, call) => {
    const id = agentId;
    const sent = picked;
    if (choicesSaving.has(id)) return;
    choicesSaving.add(id);
    renderChoices();
    const answer = await tried(() => call(id));
    choicesSaving.delete(id);
    const saved = Boolean(answer && answer.outcome === 'ok' && answer.choices);
    if (agentId !== id) {
      if (!saved) choicesNotSaved.set(id, sent);
      return;
    }
    if (saved) loadedChoices = answer.choices;
    picked = saved ? {} : { ...sent, ...picked };
    renderChoices();
    say(byId('choices-message'), saved ? 'choices.saved' : 'choices.saveFailed');
    if (view === 'agent' && focusLost()) byId(buttonId).focus();
  };

  const saveChoices = () => {
    const rows = (loadedChoices && loadedChoices.kinds) || [];
    const changed = Object.fromEntries(Object.entries(picked).filter(([kind, choice]) => {
      const row = rows.find((r) => r.kind === kind);
      return row && !row.locked && row.choice !== choice;
    }));
    if (!Object.keys(changed).length) return say(byId('choices-message'), 'choices.saved');
    return sendChoices('choices-save', (id) => window.agents.saveChoices(id, changed));
  };

  const renderAgentSkills = (agent) => {
    const skills = skillsOn(agent);
    byId('agent-skills-list').replaceChildren(...skills.map((skill) => el('li', { className: 'agent-skill' }, [
      el('span', { className: 'agent-skill__name', text: skill.name || skill.key }),
      skill.description ? el('span', { className: 'agent-skill__body', text: skill.description }) : null,
    ])));
    byId('agent-skills-none').hidden = skills.length > 0;
    byId('agent-skills-count').textContent = String(skills.length);
    byId('agent-skills-count').hidden = !skills.length;
  };

  /* Changing an agent goes through AlianHub's own edit, so its rules decide and the change shows there too. */
  const SKILLS_MAX = 20;
  let editing = null;
  const editDrafts = new Map();

  const editedAgent = () => (editing && agentList().find((agent) => String(agent._id) === editing.agentId)) || null;
  const librarySkill = (key) => (editing && editing.library.find((skill) => skill.key === key)) || null;

  const skillBlock = (key) => (!editing || editing.phase !== 'ok' ? null : Skills.blockOf(editing.library, key));

  const newlyOn = () => [...editing.on].filter((key) => !editing.namedKeys.has(key));

  const whyNot = (key) => {
    if (editing.on.has(key)) return null;
    const blocked = skillBlock(key);
    if (blocked) return blocked;
    return !editing.namedKeys.has(key) && editing.namedKeys.size + newlyOn().length >= SKILLS_MAX ? 'full' : null;
  };

  const editRows = () => {
    const named = (editedAgent() || {}).skills || [];
    const others = editing.library.filter((skill) => !editing.namedKeys.has(skill.key) && !skill.retiredAt && !(skill.approval && skill.approval.state === 'declined'));
    const row = (skill) => ({ key: skill.key, name: skill.name || skill.key, description: skill.description || (librarySkill(skill.key) || {}).description || '' });
    return [...named.map(row), ...others.filter((skill) => !skillBlock(skill.key)).map(row), ...others.filter((skill) => skillBlock(skill.key)).map(row)];
  };

  const skillRow = (row, index) => {
    const on = editing.on.has(row.key);
    const why = whyNot(row.key);
    const ids = { name: `edit-skill-${index}-name`, body: `edit-skill-${index}-body`, why: `edit-skill-${index}-why` };
    const described = [row.description ? ids.body : null, why ? ids.why : null].filter(Boolean).join(' ');
    const sw = el('button', {
      className: 'switch', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-labelledby': ids.name, 'aria-describedby': described || null, 'data-skill': row.key,
    }, [el('span', { className: 'switch__knob', 'aria-hidden': 'true' })]);
    sw.disabled = Boolean(why);
    sw.addEventListener('click', () => {
      if (editing.on.has(row.key)) editing.on.delete(row.key);
      else if (!whyNot(row.key)) editing.on.add(row.key);
      byId('agent-edit-message').hidden = true;
      renderEditSkills(row.key);
    });
    return el('li', { className: `skill-row${why ? ' skill-row--blocked' : ''}` }, [
      el('div', { className: 'skill-row__text' }, [
        el('span', { className: 'skill-row__name', id: ids.name, text: row.name }),
        row.description ? el('span', { className: 'skill-row__body', id: ids.body, text: row.description }) : null,
        why ? el('span', { className: 'skill-row__why', id: ids.why, text: t(`agent.skillWhy.${why}`) }) : null,
      ]),
      sw,
    ]);
  };

  const renderEditSkills = (focusKey) => {
    if (!editing) return;
    const rows = editRows();
    const list = byId('agent-edit-skills');
    list.replaceChildren(...rows.map(skillRow));
    list.hidden = !rows.length;
    byId('agent-edit-skills-count').textContent = t('agent.skillsCount', { count: editing.on.size });
    byId('agent-edit-new-skill').hidden = !(editing.phase === 'ok' && editing.rights.write);
    let status = '';
    if (editing.phase === 'loading') status = t('agent.skillsLoading');
    else if (editing.phase === 'failed') status = t('agent.skillsFailed');
    byId('agent-edit-status').textContent = status;
    const again = focusKey ? list.querySelector(`[data-skill="${focusKey}"]`) : null;
    if (again) again.focus();
  };

  const renderDescriptionCount = () => {
    byId('agent-edit-description-count').textContent = t('agent.descriptionCount', { count: byId('agent-edit-description').value.length });
  };

  const openEdit = async () => {
    const agent = agentList().find((a) => String(a._id) === agentId);
    if (!agent || !agent.mayEdit) return;
    const id = agentId;
    const named = agent.skills || [];
    const start = { name: agent.name || '', description: agent.description || '', on: skillsOn(agent).map((skill) => skill.key) };
    const now = { ...start, ...editDrafts.get(id) };
    editing = { agentId: id, phase: 'loading', library: [], rights: rightsOf(null), namedKeys: new Set(named.map((skill) => skill.key)), start, on: new Set(now.on) };
    byId('choices-part').hidden = true;
    byId('agent-edit-form').hidden = false;
    byId('agent-message').hidden = true;
    byId('agent-edit-message').hidden = true;
    byId('agent-edit-title').textContent = t('agent.editTitle', { name: agent.name || '' });
    byId('agent-edit-name').value = now.name;
    byId('agent-edit-description').value = now.description;
    renderDescriptionCount();
    renderEditSkills();
    renderAgentHero();
    byId('agent-edit-title').focus();
    const answer = await window.agents.listSkills();
    if (!editing || editing.agentId !== id) return;
    editing.phase = answer && answer.outcome === 'ok' ? 'ok' : 'failed';
    editing.library = libraryOf(answer);
    editing.rights = rightsOf(answer);
    renderEditSkills();
  };

  const refreshEditSkills = async () => {
    const id = editing.agentId;
    const answer = await window.agents.listSkills();
    if (!editing || editing.agentId !== id || !answer || answer.outcome !== 'ok') return;
    editing.library = libraryOf(answer);
    editing.rights = rightsOf(answer);
    const active = document.activeElement;
    renderEditSkills(active && byId('agent-edit-skills').contains(active) ? active.getAttribute('data-skill') : null);
  };

  const sameKeys = (a, b) => [...a].sort().join('\n') === [...b].sort().join('\n');

  /* Only what the person changed is kept, so the rest still follows AlianHub. */
  const changedInEdit = () => {
    const { start, on } = editing;
    const now = { name: byId('agent-edit-name').value, description: byId('agent-edit-description').value, on: [...on] };
    return Object.fromEntries(Object.entries(now).filter(([part, value]) => (part === 'on' ? !sameKeys(value, start.on) : value !== start[part])));
  };

  const closeEdit = ({ keep = false } = {}) => {
    if (keep) editDrafts.set(editing.agentId, changedInEdit());
    else editDrafts.delete(editing.agentId);
    editing = null;
    if (skillForm && skillForm.from === 'edit') closeSkillForm({ focus: false, keep });
    byId('agent-edit-form').hidden = true;
    byId('choices-part').hidden = false;
    renderAgentHero();
    if (!keep && !byId('agent-edit').hidden) byId('agent-edit').focus();
  };

  const skillsToSend = (agent) => Skills.skillsToSend(agent.skills || [], editing.on, editing.phase === 'ok' ? editing.library : null);

  const saveEdit = async () => {
    const agent = editedAgent();
    if (!agent) return undefined;
    const message = byId('agent-edit-message');
    const name = byId('agent-edit-name').value.replace(/\s+/g, ' ').trim();
    const description = byId('agent-edit-description').value.trim();
    if (!name || name.length > 80) {
      byId('agent-edit-name').focus();
      return say(message, 'agent.nameEmpty');
    }
    if (description.length > 1000) {
      byId('agent-edit-description').focus();
      return say(message, 'agent.descriptionLong');
    }
    const body = {};
    if (name !== agent.name) body.name = name;
    if (description !== (agent.description || '')) body.description = description;
    if (!sameKeys(editing.on, skillsOn(agent).map((skill) => skill.key))) body.skills = skillsToSend(agent);
    if (!Object.keys(body).length) return say(message, 'agent.nothingChanged');
    const id = editing.agentId;
    byId('agent-edit-save').disabled = true;
    say(message, 'agent.saving');
    const saved = await window.agents.updateAgent(id, body);
    byId('agent-edit-save').disabled = false;
    if (saved && saved.outcome === 'ok') editDrafts.delete(id);
    if (!editing || editing.agentId !== id) return undefined;
    if (saved && saved.outcome === 'ok') {
      let key = 'agent.saved';
      if (saved.pendingRevision) key = 'agent.savedWaits';
      else if (saved.waitsForApproval) key = 'agent.savedNotApproved';
      closeEdit();
      return say(byId('agent-message'), key);
    }
    if (saved && saved.code === 'skill_risk') return say(message, 'agent.skillRisk', { names: (saved.refusedSkills || []).join(', ') });
    if (saved && saved.skillsCantRun) return say(message, 'agent.skillsBroken');
    if (saved && saved.status === 403) return say(message, 'agent.saveRefused');
    return say(message, 'agent.saveFailed');
  };

  /* Settings: the workspace's master rules. Owners and admins change them here or in AlianHub; everyone else reads them. */
  let rulesKept = null;
  let rulesSaving = false;

  const rulesLimitsNow = () => Object.fromEntries(MasterRules.KINDS.map((kind) => [kind, byId(`rules-limit-${kind}`).value]));

  const rulesEdited = () => MasterRules.changed(rulesKept, byId('rules-words').value, rulesLimitsNow());

  const renderRulesForm = () => {
    byId('rules-count').textContent = t('rules.count', { count: byId('rules-words').value.length, max: MasterRules.WORDS_MAX });
    byId('rules-save').disabled = rulesSaving || !rulesEdited();
  };

  const buildRuleLimits = () => byId('rules-limits').replaceChildren(...MasterRules.KINDS.map((kind) => el('div', { className: 'row' }, [
    el('label', { className: 'row__title rules__kind', for: `rules-limit-${kind}`, text: t(`choices.kinds.${kind}.title`) }),
    el('select', { className: 'select', id: `rules-limit-${kind}` }, MasterRules.choicesFor(kind).map((choice) => el('option', { value: choice, text: t(`rules.choices.${choice}`) }))),
  ])));

  const rulesChangedLine = (rules) => {
    if (!rules.updatedAt) return t('rules.neverChanged');
    const when = new Date(rules.updatedAt).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    return rules.updatedBy ? t('rules.changedBy', { name: rules.updatedBy.name, when }) : t('rules.changedAt', { when });
  };

  const showRules = (rules) => {
    byId('rules-trouble').hidden = true;
    byId('rules-body').hidden = false;
    byId('rules-words').value = rules.words;
    byId('rules-words').readOnly = !rules.mayChange;
    /* A text field changes line ends, so what it holds now is what an edit is measured against. */
    rulesKept = { words: byId('rules-words').value.trim(), limits: MasterRules.limitsOf(rules.limits) };
    MasterRules.KINDS.forEach((kind) => {
      const select = byId(`rules-limit-${kind}`);
      select.value = rulesKept.limits[kind];
      select.disabled = !rules.mayChange;
    });
    byId('rules-changed').textContent = rulesChangedLine(rules);
    byId('rules-who').textContent = t(rules.mayChange ? 'rules.youCanChange' : 'rules.readOnly');
    byId('rules-actions').hidden = !rules.mayChange;
    renderRulesForm();
  };

  /* Rules the person is part way through changing stay as they are on screen, also when they started while this was on its way. */
  const loadRules = async () => {
    if (rulesSaving || rulesEdited()) return;
    const answer = await window.agents.masterRules();
    if (rulesSaving || rulesEdited()) return;
    if (!answer || answer.outcome !== 'ok' || !answer.rules) {
      rulesKept = null;
      byId('rules-body').hidden = true;
      byId('rules-trouble').hidden = false;
      byId('rules-trouble-text').textContent = t('rules.loadFailed');
      return;
    }
    showRules(answer.rules);
  };

  const saveRules = async () => {
    const message = byId('rules-message');
    const words = byId('rules-words').value;
    if (words.trim().length > MasterRules.WORDS_MAX) return say(message, 'rules.tooLong', { max: MasterRules.WORDS_MAX });
    if (!rulesEdited()) return say(message, 'rules.nothingChanged');
    rulesSaving = true;
    renderRulesForm();
    say(message, 'rules.saving');
    const saved = await window.agents.saveMasterRules({ words, limits: rulesLimitsNow() });
    rulesSaving = false;
    if (saved && saved.outcome === 'ok' && saved.rules) {
      const typed = byId('rules-words').value;
      showRules(saved.rules);
      if (typed !== words) byId('rules-words').value = typed;
      renderRulesForm();
      return say(message, 'rules.saved');
    }
    renderRulesForm();
    return say(message, saved && saved.status === 403 ? 'rules.saveRefused' : 'rules.saveFailed');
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
      const back = el('button', { className: 'btn btn--small', type: 'button', 'aria-label': t('settings.putBackLabel', { file: copy.file, day }), text: t('settings.putBack') });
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
    byId('at-once').value = String(state.helpersAtOnce || 3);
    byId('version').textContent = t('computer.version', { version: state.version });
    const signingKey = { signed: 'computer.signedBuild', unsigned: 'computer.unsignedBuild', development: 'computer.developmentBuild' }[state.signing];
    byId('signing').textContent = signingKey ? t(signingKey) : '';
  };

  /* Why work waits, with one button. */
  let wantsSignIn = false;

  const waitAction = (action) => {
    if (action === 'signIn') {
      wantsSignIn = true;
      return show('connect');
    }
    if (action === 'claudeSignIn') return window.agents.claudeSignIn('claude');
    if (action === 'retry') return window.agents.checkNow();
    if (action === 'wake') return window.agents.forgetWake().then(() => window.agents.checkNow());
    if (action === 'folder') return chooseFolder(['wait-error']);
    return go('agents');
  };

  const renderWait = (box, prefix) => {
    const wait = current ? WaitView.waitFor(current) : null;
    box.hidden = !wait;
    if (!wait) return null;
    byId(`${prefix}-title`).textContent = t(wait.title.key, wait.title.params);
    byId(`${prefix}-body`).textContent = t(wait.body.key, wait.body.params);
    const button = byId(`${prefix}-button`);
    button.textContent = t(wait.button.key);
    button.dataset.action = wait.action;
    Icons.draw(byId(`${prefix}-icon`), wait.icon);
    return wait;
  };

  const renderLastEnd = (lastEnd) => {
    byId('last-end').hidden = !lastEnd;
    byId('last-end-see').hidden = !(lastEnd && lastEnd.runId);
    if (!lastEnd) return;
    if (lastEnd.state === 'failed') byId('last-end-text').textContent = lastEnd.reason ? t('jobs.failedTitle', { reason: lastEnd.reason }) : t('result.titleNoName');
    else byId('last-end-text').textContent = t(lastEnd.state === 'stopped' ? 'jobs.stoppedTitle' : 'jobs.doneTitle');
  };

  /* All your teams, and a job given by typing. */
  let viewTeamId = null;
  let live = null;

  const teamList = () => ((current && current.teams && current.teams.list) || []);
  const idOf = (thing) => String((thing && (thing._id || thing.id)) || '');
  const jobTeam = () => (current && current.jobs && current.jobs.team) || null;
  const liveTeamId = () => (jobTeam() && jobTeam().teamId) || null;

  const teamLine = (team) => {
    const jobs = current.jobs || {};
    const id = idOf(team);
    if (liveTeamId() === id && jobs.phase === 'working') return live && live.runId === jobTeam().runId ? t(live.team.title.key, live.team.title.params) : t('teams.lineWorking');
    if (WaitView.heldWords(jobs.trouble) || (liveTeamId() === id && jobs.phase === 'resting')) return t('teams.lineResting');
    const waits = (jobs.waiting || []).find((w) => w.teamId === id);
    if (waits) return t(waits.waitsFor === 'agent' ? 'teams.lineWaitsForAgent' : 'teams.lineWaitsForTeam');
    if (team.openJobs > 1) return t('teams.lineJobs', { count: team.openJobs });
    if (team.openJobs === 1) return t('teams.lineOneJob');
    return t('teams.lineReady');
  };

  const teamSkills = (team) => {
    const seen = new Map();
    (Array.isArray(team.agents) ? team.agents : []).forEach((member) => (Array.isArray(member.skills) ? member.skills : []).forEach((skill) => {
      if (skill && skill.key && !seen.has(skill.key)) seen.set(skill.key, skill);
    }));
    return [...seen.values()];
  };

  const countOf = (prefix, count, none) => {
    if (count === 0 && none) return t(`${prefix}None`);
    return t(count === 1 ? `${prefix}One` : `${prefix}Many`, { count });
  };

  const teamCount = (team) => t('team.about.count', {
    agents: countOf('team.about.agents', (Array.isArray(team.agents) ? team.agents : []).length, false),
    skills: countOf('team.about.skills', teamSkills(team).length, true),
  });

  const teamCard = (team) => {
    const id = idOf(team);
    const members = Array.isArray(team.agents) ? team.agents : [];
    const jobs = current.jobs || {};
    const working = liveTeamId() === id && jobs.phase === 'working';
    const line = teamLine(team);
    const crew = [...members.filter((m) => m.role === 'lead'), ...members.filter((m) => m.role !== 'lead')]
      .map((member) => avatarNode(member.name, { lead: member.role === 'lead', size: 'sm' }));
    const pills = [
      working ? el('span', { className: 'pill pill--work', text: line }) : null,
      team.waitingForAdmin ? el('span', { className: 'pill pill--ask', text: t('teams.waitingForAdmin') }) : null,
    ].filter(Boolean);
    const count = teamCount(team);
    const card = el('button', { className: 'team-card', type: 'button', 'data-focus': `team-${id}`, 'aria-label': t('teams.openAbout', { label: t('teams.open', { name: team.name || '', line }), count }) }, [
      el('span', { className: 'team-card__crew', 'aria-hidden': 'true' }, crew),
      el('span', { className: 'team-card__name', 'aria-hidden': 'true', text: team.name || '' }),
      working ? null : el('span', { className: 'team-card__line', 'aria-hidden': 'true', text: line }),
      pills.length ? el('span', { className: 'team-card__pills', 'aria-hidden': 'true' }, pills) : null,
      el('span', { className: 'team-card__count', 'aria-hidden': 'true', text: count }),
    ]);
    card.addEventListener('click', () => {
      viewTeamId = id;
      go('team');
    });
    return el('li', {}, [card]);
  };

  /* A job given to one agent has no team, so it gets a card of its own while it runs. */
  const soloCard = () => {
    const jobs = current.jobs || {};
    const team = jobTeam();
    if (!team || !team.runId || team.runId !== jobs.runId || team.teamId) return null;
    const roster = Array.isArray(team.roster) ? team.roster : [];
    const agent = roster.find((m) => m.role === 'lead') || roster[0] || {};
    const name = agent.name || jobs.agentName || '';
    const working = jobs.phase === 'working';
    let line = t('teams.lineResting');
    if (working) line = live && live.runId === team.runId ? t(live.team.title.key, live.team.title.params) : t('teams.lineWorking');
    const card = el('button', { className: 'team-card', type: 'button', 'data-focus': 'solo', 'aria-label': t('teams.openSolo', { name, line }) }, [
      el('span', { className: 'team-card__crew', 'aria-hidden': 'true' }, [avatarNode(name, { lead: true, size: 'sm' })]),
      el('span', { className: 'team-card__name', 'aria-hidden': 'true', text: name }),
      working
        ? el('span', { className: 'team-card__pills', 'aria-hidden': 'true' }, [el('span', { className: 'pill pill--work', text: line })])
        : el('span', { className: 'team-card__line', 'aria-hidden': 'true', text: line }),
    ]);
    card.addEventListener('click', () => {
      viewTeamId = null;
      go('team');
    });
    return el('li', {}, [card]);
  };

  const teamsTitle = () => {
    const jobs = current.jobs || {};
    const teams = current.teams || {};
    const named = teamList().find((team) => idOf(team) === liveTeamId());
    const name = (named && named.name) || (jobTeam() && jobTeam().teamName) || jobs.agentName;
    if (jobs.phase === 'working' && name) return t('teams.titleWorking', { name });
    if (jobs.phase === 'resting' && name) return t('teams.titleResting', { name });
    if (teams.phase === 'ok' && !teamList().length) return t('teams.titleNone');
    return t('teams.title');
  };

  const renderTeams = () => {
    const teams = current.teams || { phase: 'idle', list: [] };
    byId('agents-title').textContent = teamsTitle();
    const grid = byId('teams-grid');
    const key = JSON.stringify([teams.list, current.jobs && current.jobs.phase, current.jobs && current.jobs.trouble, current.jobs && current.jobs.waiting, liveTeamId(), jobTeam() && jobTeam().runId, live && live.team.title]);
    if (grid.dataset.key !== key) {
      grid.dataset.key = key;
      redrawKeepingFocus(grid, [soloCard(), ...teams.list.map(teamCard)]);
    }
    let status = '';
    if (teams.phase === 'loading') status = t('teams.loading');
    else if (teams.phase === 'failed') status = t('teams.failed');
    else if (teams.phase === 'ok' && !teams.list.length) status = t('teams.noneBody');
    byId('teams-status').textContent = status;
    const select = byId('give-team');
    const options = teams.list.map((team) => `${idOf(team)}|${team.name}`).join(',');
    if (select.dataset.key !== options) {
      const chosen = select.value;
      select.dataset.key = options;
      select.replaceChildren(...teams.list.map((team) => el('option', { value: idOf(team), text: team.name || '' })));
      if (teams.list.some((team) => idOf(team) === chosen)) select.value = chosen;
    }
    select.disabled = !teams.list.length;
  };

  /* The run whose note says "It starts in a few seconds": the note goes once that run has started. */
  let givenRunId = null;

  const dropGivenNote = ({ runId, lastEnd }) => {
    if (!givenRunId || ![runId, lastEnd && lastEnd.runId].includes(givenRunId)) return;
    givenRunId = null;
    say(byId('give-message'));
  };

  const giveJob = async () => {
    givenRunId = null;
    const field = byId('give-text');
    const words = field.value;
    const teamId = byId('give-team').value;
    const message = byId('give-message');
    if (!teamList().length) return say(message, 'teams.give.noTeam');
    if (!words.trim()) {
      field.focus();
      return say(message, 'teams.give.empty');
    }
    const team = teamList().find((item) => idOf(item) === teamId) || {};
    const given = await sendField('give-text', 'give-button', () => window.agents.giveTeamJob(teamId, words.trim()));
    if (!given) return undefined;
    if (given.outcome === 'ok') {
      const { run, deduplicated } = given.data || {};
      if (!deduplicated) givenRunId = idOf(run);
      return say(message, deduplicated ? 'teams.give.already' : 'teams.give.given', { name: team.name || '' });
    }
    putBack(field, words);
    return say(message, WaitView.giveWords(given.code) || (given.outcome === 'taken' || given.outcome === 'refused' ? 'teams.give.refused' : 'teams.give.failed'));
  };

  /* The team at work, painted from reported steps only. */
  const BACK_MS = 2500;
  const REPLAY_MS = 250;
  const SVG = 'http://www.w3.org/2000/svg';
  const WAYS = { out: 'wire wire--out', back: 'wire wire--back' };

  const wirePath = (d) => {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', 'wire');
    return path;
  };

  const wireBox = (className, paths) => {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('viewBox', '0 0 30 64');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    paths.forEach((path) => path && svg.appendChild(path));
    return svg;
  };

  const paintWires = () => {
    if (!live) return;
    const agents = [...live.team.agents.values()];
    const helpers = agents.filter((agent) => !agent.lead);
    const flows = {};
    helpers.forEach((agent) => {
      const nodes = live.faces.get(agent.key);
      if (nodes && nodes.back) flows[agent.key] = 'back';
      else if (agent.busy) flows[agent.key] = 'out';
    });
    const pieces = TeamView.flowSegments(helpers.map((agent) => agent.key), flows);
    const paint = (path, way) => {
      const want = WAYS[way] || 'wire';
      if (path && path.getAttribute('class') !== want) path.setAttribute('class', want);
    };
    agents.filter((agent) => agent.lead).forEach((agent) => paint((live.faces.get(agent.key) || { wires: {} }).wires.down, pieces.lead));
    helpers.forEach((agent, index) => {
      const nodes = live.faces.get(agent.key);
      if (!nodes) return;
      paint(nodes.wires.up, pieces.helpers[index].up);
      paint(nodes.wires.down, pieces.helpers[index].down);
      paint(nodes.wires.elbow, pieces.helpers[index].elbow);
    });
  };

  const paintAgent = (agent) => {
    const nodes = live.faces.get(agent.key);
    if (!nodes) return;
    nodes.line.textContent = t(agent.line.key, agent.line.params);
    Faces.paint(nodes.face, agent.mood);
    paintStatus(nodes.status, agent.mood);
    paintWires();
  };

  const stepState = (index) => {
    const reached = live.team.stage;
    if (index < reached || (index === reached && live.team.ended === 'done')) return 'done';
    return index === reached ? 'now' : 'ahead';
  };

  const STEP_WORDS = { done: 'team.stageDone', now: 'team.stageNow', ahead: 'team.stageAhead' };

  const paintTitle = () => {
    if (!live) return;
    byId('team-title').textContent = live.replay ? t('team.replaying') : t(live.team.title.key, live.team.title.params);
    const name = live.info.teamName || '';
    const note = live.info.note || live.info.taskName || '';
    byId('team-sub').textContent = name ? t(note ? 'team.sub' : 'team.subNoNote', { team: name, note }) : note;
    byId('team-steps').replaceChildren(...TeamView.STAGES.map((stage, index) => {
      const state = stepState(index);
      const words = t(`team.stages.${stage}`);
      return el('li', { className: `steps__item steps__item--${state}`, 'aria-label': t(STEP_WORDS[state], { name: words }) }, [
        el('span', { className: 'steps__bar', 'aria-hidden': 'true' }), el('span', { 'aria-hidden': 'true', text: words }),
      ]);
    }));
  };

  const memberName = (agent, info) => {
    const tag = agent.lead ? el('span', { className: 'member__tag', text: t('team.lead') }) : null;
    if (!info.runId) return el('p', { className: 'member__name' }, [el('span', { text: agent.name }), tag]);
    const open = el('button', { className: 'member__open', type: 'button', 'data-focus': `member-${agent.key}`, 'aria-label': t('closeUp.watch', { name: agent.name }), text: agent.name });
    open.addEventListener('click', () => openCloseUp(agent.key));
    return el('p', { className: 'member__name' }, [open, tag]);
  };

  const teamOf = (roster, { idle = false } = {}) => TeamView.createTeam(roster || [], { idle, helperName: t('team.extraHelper') });

  /* The lead's avatar sits where the helpers' connector starts, so the trunk drops straight from it. */
  const buildStage = (info, { idle = false, team = null } = {}) => {
    const built = team || teamOf(info.roster, { idle });
    const agents = [...built.agents.values()];
    const helpers = agents.filter((agent) => !agent.lead);
    const faces = new Map();
    const items = [...agents.filter((agent) => agent.lead), ...helpers].map((agent) => {
      const last = helpers.indexOf(agent) === helpers.length - 1;
      const wires = agent.lead
        ? { down: helpers.length ? wirePath('M15 47V64') : null }
        : { up: wirePath('M15 0V32'), down: last ? null : wirePath('M15 32V64'), elbow: wirePath('M15 32H40') };
      const box = agent.lead
        ? (wires.down ? wireBox('member__down', [wires.down]) : null)
        : wireBox('member__wires', [wires.up, wires.down, wires.elbow]);
      const line = el('p', { className: 'member__line' });
      const status = statusParts();
      const face = avatarNode(agent.name, { lead: agent.lead, mood: agent.mood, live: true });
      faces.set(agent.key, { line, status, wires, back: false, face });
      return el('li', { className: `member${agent.lead ? ' member--lead' : ''}` }, [
        box,
        face,
        el('div', { className: 'member__text' }, [memberName(agent, info), line]),
        status.node,
      ]);
    });
    redrawKeepingFocus(byId('team-faces'), items);
    const same = live && live.info === info ? live : { runId: info.runId || null, info, pending: [], raf: 0, lastStepAt: Date.now(), replay: null, backTimers: new Map() };
    live = Object.assign(same, { team: built, faces });
    agents.forEach(paintAgent);
    paintTitle();
  };

  const flowBack = (key) => {
    const nodes = live.faces.get(key);
    if (!nodes) return;
    nodes.back = true;
    clearTimeout(live.backTimers.get(key));
    const team = live;
    live.backTimers.set(key, setTimeout(() => {
      nodes.back = false;
      if (live === team) paintWires();
    }, BACK_MS));
  };

  const flush = () => {
    if (!live) return;
    live.raf = 0;
    const steps = live.pending.splice(0);
    const changed = new Set();
    let grew = false;
    steps.forEach((step) => {
      const known = live.team.agents.size;
      const result = TeamView.applyStep(live.team, step);
      if (live.team.agents.size !== known) grew = true;
      if (!result) return;
      result.changed.forEach((key) => changed.add(key));
      if (result.flow && result.flow.way === 'back') flowBack(result.flow.helper);
    });
    if (grew) buildStage(live.info, { team: live.team });
    else {
      changed.forEach((key) => paintAgent(live.team.agents.get(key)));
      paintWires();
    }
    if (steps.length) {
      applyAsking();
      paintTitle();
    }
    if (view === 'agents') renderTeams();
    if (steps.length && view === 'team') renderTalk();
  };

  /* Steps wait at most one animation frame: what arrives together is painted together. */
  const queueStep = (step) => {
    if (!live) return;
    live.pending.push(step);
    live.lastStepAt = Date.now();
    if (!live.raf) live.raf = requestAnimationFrame(flush);
  };

  let syncing = false;

  /* The job lives in the main process; the window catches up from its journal whenever it opens or a job starts. */
  const syncLive = () => {
    const team = jobTeam();
    if (!current || !team || !team.runId || (live && live.replay)) return;
    if ((live && live.runId === team.runId) || syncing) return;
    syncing = true;
    window.agents.jobSteps().then((journal) => {
      syncing = false;
      if (!journal || !journal.team || journal.runId !== team.runId) return;
      const built = teamOf(journal.team.roster);
      (journal.steps || []).forEach((step) => TeamView.applyStep(built, step));
      buildStage(journal.team, { team: built });
      live.lastStepAt = journal.lastStepAt || Date.now();
      applyAsking();
      if (view === 'team') renderTeamPage();
      if (view === 'agents') renderTeams();
    }).catch(() => { syncing = false; });
  };

  const idleStage = (team) => {
    const roster = (team.agents || []).map((member) => ({ key: member.role === 'lead' ? 'lead' : String(member._id), name: member.name, role: member.role }));
    buildStage({ runId: null, teamId: idOf(team), teamName: team.name, note: '', roster }, { idle: true });
  };

  const stopReplay = () => {
    if (!live || !live.replay) return;
    clearInterval(live.replay);
    live = null;
    syncLive();
  };

  const replay = async (recorded = null) => {
    const journal = recorded || await window.agents.jobSteps();
    if (!journal || !journal.team) return;
    if (recorded) {
      viewTeamId = null;
      show('team');
    }
    if (live) clearInterval(live.replay);
    live = null;
    /* An old job's agents have no close-up: that page shows the job at work now. */
    buildStage(recorded ? { ...journal.team, runId: null } : journal.team);
    const steps = (journal.steps || []).slice();
    const team = live;
    live.runId = null;
    live.replay = setInterval(() => {
      if (live !== team) return clearInterval(team.replay);
      const step = steps.shift();
      if (!step) {
        clearInterval(team.replay);
        live.replay = null;
        paintTitle();
        live = null;
        syncLive();
        return renderTeamPage();
      }
      live.pending.push(step);
      if (!live.raf) live.raf = requestAnimationFrame(flush);
      return undefined;
    }, REPLAY_MS);
    paintTitle();
    renderTeamPage();
    byId('team-to-now').focus();
  };

  /* What this team can do: the description is the team's own and only its owner sees the team, so it can always be changed. */
  let aboutTeamId = null;
  let aboutEditing = false;
  const aboutDrafts = new Map();

  const keepAbout = () => {
    const typed = byId('team-about-field').value;
    if (typed !== ((aboutTeam() || {}).description || '')) aboutDrafts.set(aboutTeamId, typed);
  };

  const renderTeamAbout = (team) => {
    const id = team ? idOf(team) : null;
    if (id !== aboutTeamId) {
      if (aboutEditing) keepAbout();
      aboutTeamId = id;
      aboutEditing = false;
      byId('team-about-message').hidden = true;
    }
    byId('team-about').hidden = !team;
    if (!team) return;
    byId('team-about-count').textContent = teamCount(team);
    const text = byId('team-about-text');
    text.textContent = team.description || t('team.about.noDescription');
    text.classList.toggle('team-about__text--none', !team.description);
    text.hidden = aboutEditing;
    byId('team-about-edit').hidden = aboutEditing;
    byId('team-about-form').hidden = !aboutEditing;
    const members = Array.isArray(team.agents) ? team.agents : [];
    const key = JSON.stringify([members, team.description]);
    if (byId('team-about-members').dataset.key === key) return;
    byId('team-about-members').dataset.key = key;
    byId('team-about-members').replaceChildren(...[...members.filter((m) => m.role === 'lead'), ...members.filter((m) => m.role !== 'lead')].map((member) => {
      const place = t(member.role === 'lead' ? 'team.about.lead' : 'team.about.helper');
      return el('li', { className: 'team-about__member' }, [
        avatarNode(member.name, { lead: member.role === 'lead', size: 'sm' }),
        el('span', { className: 'team-about__who' }, [
          el('span', { className: 'team-about__name', text: member.name || '' }),
          el('span', { className: 'team-about__role', text: member.roleName ? t('team.about.memberRole', { role: place, roleName: member.roleName }) : place }),
        ]),
      ]);
    }));
    byId('team-about-skills').replaceChildren(...teamSkills(team).map((skill) => el('li', { className: 'skill-chip', text: skill.name || skill.key })));
  };

  const aboutTeam = () => teamList().find((item) => idOf(item) === aboutTeamId) || null;

  const openAbout = () => {
    const team = aboutTeam();
    if (!team) return;
    aboutEditing = true;
    byId('team-about-field').value = aboutDrafts.has(aboutTeamId) ? aboutDrafts.get(aboutTeamId) : team.description || '';
    byId('team-about-message').hidden = true;
    renderTeamAbout(team);
    byId('team-about-field').focus();
  };

  const closeAbout = () => {
    aboutDrafts.delete(aboutTeamId);
    aboutEditing = false;
    renderTeamAbout(aboutTeam());
    byId('team-about-edit').focus();
  };

  const saveAbout = async () => {
    const team = aboutTeam();
    if (!team) return undefined;
    const message = byId('team-about-message');
    const description = byId('team-about-field').value.trim();
    if (description.length > 500) {
      byId('team-about-field').focus();
      return say(message, 'team.about.long');
    }
    if (description === (team.description || '')) return closeAbout();
    const id = idOf(team);
    byId('team-about-save').disabled = true;
    say(message, 'team.about.saving');
    const answer = await window.agents.updateTeam(id, { description });
    byId('team-about-save').disabled = false;
    const saved = Boolean(answer && answer.outcome === 'ok');
    if (saved) {
      team.description = description;
      aboutDrafts.delete(id);
    }
    if (aboutTeamId !== id) return undefined;
    if (saved) closeAbout();
    return say(message, saved ? 'team.about.saved' : 'team.about.failed');
  };

  const renderTeamPage = () => {
    if (!current) return;
    const jobs = current.jobs || {};
    const connected = current.phase === 'connected';
    const team = teamList().find((item) => idOf(item) === viewTeamId);
    renderTeamAbout(team || teamList().find((item) => idOf(item) === liveTeamId()) || null);
    const showingLive = Boolean(jobTeam() && (!viewTeamId || liveTeamId() === viewTeamId));
    if (!showingLive && team && (!live || live.runId || live.info.teamId !== viewTeamId)) idleStage(team);
    if (showingLive) syncLive();
    byId('team-pause').hidden = Boolean(jobs.paused) || !connected;
    byId('team-carry-on').hidden = !jobs.paused || !connected;
    const replaying = Boolean(live && live.replay);
    byId('team-from-start').hidden = replaying || !showingLive;
    byId('team-to-now').hidden = !replaying;
    const slow = Boolean(showingLive && jobs.phase === 'working' && live && !replaying && Date.now() - live.lastStepAt > TeamView.SLOW_MS);
    byId('team-slow').hidden = !slow;
    byId('team-stage').classList.toggle('stage--still', slow || current.motion === false);
    byId('closeup-face').classList.toggle('stage--still', slow || current.motion === false);
  };

  /* Words in, a suggestion out, changed here, and saved only by Save. */
  let draft = null;
  let draftAsk = 0;

  const takeName = (member) => {
    const name = member.typed.replace(/\s+/g, ' ').trim();
    if (!name || name.length > 60) return false;
    Object.assign(member, { name, renaming: false });
    return true;
  };

  const renameField = (member) => {
    const field = el('input', { className: 'field', type: 'text', maxlength: '60', 'data-focus': `name-${member.ref}`, 'aria-label': t('newTeam.renameField', { name: member.name }) });
    field.value = member.typed;
    field.addEventListener('input', () => { member.typed = field.value; });
    const done = el('button', { className: 'btn btn--small', type: 'button', text: t('newTeam.renameDone') });
    const finish = () => {
      if (!takeName(member)) return say(byId('new-save-message'), 'newTeam.renameEmpty');
      byId('new-save-message').hidden = true;
      renderDraft(`rename-${member.ref}`);
      return undefined;
    };
    done.addEventListener('click', finish);
    field.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      finish();
    });
    return el('div', { className: 'draft__edit' }, [field, done]);
  };

  const memberRow = (member, role) => {
    const isNew = !member.existing;
    const children = [
      avatarNode(member.name, { lead: role === 'lead' }),
      el('div', { className: 'draft__text' }, [
        el('span', { className: 'draft__role', text: t(role === 'lead' ? 'newTeam.lead' : 'newTeam.helper') }),
        el('span', { className: 'draft__name', text: member.name }),
        el('span', { className: 'draft__body', title: member.description || null, text: member.description || t(isNew ? 'newTeam.newAgent' : 'newTeam.yourAgent') }),
      ]),
    ];
    if (member.renaming) children.push(renameField(member));
    else if (isNew) {
      const rename = el('button', { className: 'btn btn--ghost btn--small draft__rename', type: 'button', 'data-focus': `rename-${member.ref}`, 'aria-label': t('newTeam.renameLabel', { name: member.name }), text: t('newTeam.rename') });
      rename.addEventListener('click', () => {
        Object.assign(member, { renaming: true, typed: member.name });
        renderDraft(`name-${member.ref}`);
      });
      children.push(rename);
    }
    if (role === 'helper' && draft.helpers.length > 1) {
      const remove = el('button', { className: 'btn btn--ghost btn--small draft__remove', type: 'button', 'aria-label': t('newTeam.removeLabel', { name: member.name }), text: t('newTeam.remove') });
      remove.addEventListener('click', () => {
        draft.helpers = draft.helpers.filter((h) => h !== member);
        membersChanged('new-name');
      });
      children.push(remove);
    }
    return el('li', { className: `draft__member${role === 'lead' ? ' draft__member--lead' : ''}` }, children);
  };

  const renderDraft = (focusKey) => {
    byId('new-empty').hidden = Boolean(draft);
    byId('new-draft').hidden = !draft;
    byId('new-build').classList.toggle('btn--primary', !draft);
    renderMore();
    if (!draft) return;
    byId('new-members').replaceChildren(memberRow(draft.lead, 'lead'), ...draft.helpers.map((h) => memberRow(h, 'helper')));
    if (focusKey === 'new-name') byId('new-name').focus();
    else if (focusKey) {
      const again = byId('new-members').querySelector(`[data-focus="${focusKey}"]`) || byId('new-more').querySelector(`[data-focus="${focusKey}"]`);
      if (again) again.focus();
    }
  };

  const buildDraft = async () => {
    const words = byId('new-words').value.trim();
    const message = byId('new-message');
    if (!words || words.length > 2000) {
      byId('new-words').focus();
      return say(message, 'newTeam.words');
    }
    draftAsk += 1;
    const ask = draftAsk;
    say(message, 'newTeam.building');
    byId('new-build').disabled = true;
    const answer = await window.agents.draftTeam(words);
    if (ask !== draftAsk) return undefined;
    byId('new-build').disabled = false;
    if (!answer || answer.outcome !== 'ok' || !answer.data || !answer.data.lead) {
      return say(message, answer && answer.code === 'words' ? 'newTeam.words' : 'newTeam.draftFailed');
    }
    message.hidden = true;
    const { data } = answer;
    const member = (m) => ({ ...m, renaming: false });
    draft = { name: data.name || '', folderName: data.folderName || '', lead: member(data.lead), helpers: (data.helpers || []).map(member), newAgents: data.newAgents || [] };
    byId('new-name').value = draft.name;
    byId('new-description').value = data.description || '';
    byId('new-save-message').hidden = true;
    renderDraft('new-name');
    return undefined;
  };

  const dropDraft = () => {
    draft = null;
    ['new-words', 'new-name', 'new-description'].forEach((id) => { byId(id).value = ''; });
    renderDraft();
  };

  const saveDraft = async () => {
    const name = byId('new-name').value.replace(/\s+/g, ' ').trim();
    const description = byId('new-description').value.trim();
    const message = byId('new-save-message');
    if (!name || name.length > 60) {
      byId('new-name').focus();
      return say(message, 'newTeam.name');
    }
    if (description.length > 500) {
      byId('new-description').focus();
      return say(message, 'newTeam.descriptionLong');
    }
    const members = [draft.lead, ...draft.helpers];
    const unnamed = members.filter((member) => member.renaming).find((member) => !takeName(member));
    renderDraft(unnamed ? `name-${unnamed.ref}` : '');
    if (unnamed) return say(message, 'newTeam.renameEmpty');
    const fromWords = draft.newAgents.map((agent) => {
      const member = members.find((m) => m.newKey === agent.key || m.ref === `new:${agent.key}`);
      return member ? { key: agent.key, name: member.name, description: agent.description || member.description || '' } : null;
    }).filter(Boolean);
    const forRoles = members.filter((m) => !m.existing && m.role).map((m) => ({ key: m.newKey, name: m.name, role: m.role }));
    const newAgents = [...fromWords, ...forRoles];
    byId('new-save').disabled = true;
    say(message, 'newTeam.saving');
    const saved = await window.agents.saveTeam({ name, description, folderName: draft.folderName, leadId: draft.lead.ref, helperIds: draft.helpers.map((h) => h.ref), newAgents });
    byId('new-save').disabled = false;
    if (saved && saved.outcome === 'ok') {
      const team = (saved.data && saved.data.team) || {};
      dropDraft();
      message.hidden = true;
      go('agents');
      return say(byId('give-message'), team.waitingForAdmin ? 'newTeam.savedWaiting' : 'newTeam.saved', { name: team.name || name });
    }
    const code = saved && saved.code;
    return say(message, code && lookup(`newTeam.errors.${code}`) ? `newTeam.errors.${code}` : 'newTeam.errors.failed');
  };

  const renderExamples = () => {
    const examples = lookup('newTeam.examples') || [];
    byId('new-examples').replaceChildren(...examples.map((words) => {
      const chip = el('button', { className: 'chip', type: 'button', text: words });
      chip.addEventListener('click', () => {
        byId('new-words').value = words;
        buildDraft();
      });
      return el('li', {}, [chip]);
    }));
  };

  let ready = null;
  let readyKind = null;
  let readyLoading = false;

  const kindName = (key) => lookup(`newTeam.readyMade.kinds.${key}`) || ReadyTeams.labelOf(key);
  const teamName = (key) => lookup(`newTeam.readyMade.teams.${key}`) || ReadyTeams.labelOf(key);
  const ownLine = (role) => t('newTeam.readyMade.alreadyPlays', { role: role.name });

  const readyAbout = () => t('newTeam.readyMade.about', {
    team: teamName(draft.ready.team), kind: kindName(draft.ready.kind), lead: draft.lead.roleName || draft.lead.name, helpers: ReadyTeams.listOf(draft.helpers.map((h) => h.roleName || h.name)),
  });

  /* The description follows the roles until the person writes their own. */
  const membersChanged = (focusKey) => {
    if (draft.ready && byId('new-description').value === draft.autoAbout) {
      draft.autoAbout = readyAbout();
      byId('new-description').value = draft.autoAbout;
    }
    renderDraft(focusKey);
  };

  const pickReady = (kind, team) => {
    draft = { name: teamName(team.key), folderName: '', newAgents: [], ...ReadyTeams.draftOf(kind, team, { ownLine }) };
    draft.autoAbout = readyAbout();
    draftAsk += 1;
    byId('new-build').disabled = false;
    byId('new-name').value = draft.name;
    byId('new-description').value = draft.autoAbout;
    byId('new-message').hidden = true;
    byId('new-save-message').hidden = true;
    renderDraft('new-name');
  };

  const addReady = (role) => {
    const member = ReadyTeams.add(draft, role, { ownLine });
    if (member) membersChanged(member.existing ? 'new-name' : `rename-${member.ref}`);
  };

  const renderMore = () => {
    const more = byId('new-more');
    more.hidden = !(draft && draft.ready && ready);
    if (more.hidden) return;
    const full = ReadyTeams.isFull(draft);
    const left = ReadyTeams.leftovers(ready, draft);
    byId('new-also-part').hidden = !left.length;
    byId('new-also').replaceChildren(...left.map((role) => {
      const chip = el('button', { className: 'chip', type: 'button', 'data-focus': `add-${role.key}`, text: t('newTeam.readyMade.add', { name: role.name }) });
      chip.disabled = full;
      chip.addEventListener('click', () => addReady(role));
      return el('li', {}, [chip]);
    }));
    const groups = ReadyTeams.addable(ready, draft);
    byId('new-add-role').replaceChildren(...groups.map(({ kind, choices }) => el('optgroup', { label: kindName(kind.key) }, choices.map(({ team, role }) => (
      el('option', { value: role.key, text: t('newTeam.readyMade.addRoleOption', { team: teamName(team.key), role: role.name }) })
    )))));
    byId('new-add-role').disabled = full || !groups.length;
    byId('new-add-role-button').disabled = full || !groups.length;
    byId('new-full').hidden = !full;
  };

  const readyCard = (kind, team) => {
    const [lead, ...others] = team.roles;
    const names = ReadyTeams.listOf(others.map((role) => role.name));
    const card = el('button', { className: 'ready-card', type: 'button', 'aria-label': t('newTeam.readyMade.pick', { team: teamName(team.key), lead: lead.name, others: names }) }, [
      el('span', { className: 'ready-card__top' }, [
        el('span', { className: 'ready-card__name', text: teamName(team.key) }),
        el('span', { className: 'pill pill--count', text: t('newTeam.readyMade.roles', { count: team.roles.length }) }),
      ]),
      el('span', { className: 'ready-card__lead', text: t('newTeam.readyMade.leads', { name: lead.name }) }),
      el('span', { className: 'ready-card__roles', text: names }),
    ]);
    card.addEventListener('click', () => pickReady(kind, team));
    return el('li', {}, [card]);
  };

  const renderReady = () => {
    const kinds = ready ? ready.kinds : [];
    if (!kinds.some((kind) => kind.key === readyKind)) readyKind = kinds.length ? kinds[0].key : null;
    byId('new-ready-kind-part').hidden = !kinds.length;
    byId('new-ready-kind').replaceChildren(...kinds.map((kind) => el('option', { value: kind.key, selected: kind.key === readyKind, text: kindName(kind.key) })));
    const kind = kinds.find((one) => one.key === readyKind);
    byId('new-ready-cards').replaceChildren(...ReadyTeams.cardsOf(kind).map((team) => readyCard(kind, team)));
    if (draft && draft.ready) renderMore();
  };

  /* Asked each time the screen opens, so a role one of the person's agents took on since is offered as that agent. */
  const loadReadyMade = async () => {
    if (readyLoading) return;
    readyLoading = true;
    if (!ready) {
      say(byId('new-ready-status'), 'newTeam.readyMade.loading');
      byId('new-ready-retry').hidden = true;
    }
    const answer = await window.agents.readyMadeTeams();
    readyLoading = false;
    if (answer && answer.outcome === 'ok' && Array.isArray(answer.kinds) && answer.kinds.length) {
      ready = { kinds: answer.kinds };
      byId('new-ready-status').hidden = true;
      byId('new-ready-retry').hidden = true;
    } else if (!ready) {
      say(byId('new-ready-status'), 'newTeam.readyMade.failed');
      byId('new-ready-retry').hidden = false;
    }
    renderReady();
  };

  /* The talk beside the team, one agent up close, the questions and the connectors. Talk and questions live in the main process. */
  let talkSnap = { runId: null, jobKey: null, awaitingReply: false, asking: null };
  const talkByKey = new Map();
  const talkAsked = new Set();
  let askingKeys = new Set();
  const questionUi = new Map();
  const answering = new Set();
  const cards = new Map();
  let resting = 0;
  let needsPick = null;
  let needsNote = null;
  let closeKey = null;
  let closeSnap = null;
  let askingStopAgent = false;
  let closeQueued = false;
  const tellDrafts = new Map();
  let apps = { phase: 'idle', agents: [], apps: [] };
  let appPick = null;
  let appNote = null;
  let appWords = '';
  let appToolsOpen = false;
  const talkParts = { entries: null, ask: null, drawnFrom: [] };

  const questionsNow = () => ((current && current.questions && current.questions.list) || []);
  const rosterNow = () => (live && live.info && Array.isArray(live.info.roster) ? live.info.roster : []);
  const isLiveJob = () => Boolean(live && live.runId && !live.replay && jobTeam() && live.runId === jobTeam().runId);
  const memberOfAgent = (agentId) => rosterNow().find((m) => String(m.agentId) === String(agentId)) || null;

  const applyAsking = () => {
    if (!live || !live.runId || live.replay) return;
    const keys = new Set(questionsNow().filter((q) => q.runId === live.runId).map((q) => (memberOfAgent(q.agentId) || {}).key).filter(Boolean));
    keys.forEach((key) => {
      const agent = live.team.agents.get(key);
      if (!agent || agent.mood === 'asking') return;
      TeamView.applyStep(live.team, { type: 'step', agent: key, kind: 'asking' });
      paintAgent(agent);
    });
    const gone = [...askingKeys].some((key) => !keys.has(key));
    askingKeys = keys;
    if (gone) {
      live = null;
      syncLive();
    }
  };

  const whereWords = (where) => {
    const kind = where && where.kind;
    return ['task', 'project', 'app'].includes(kind) ? t(`needs.where.${kind}`, { name: where.name || '' }) : t('needs.where.none');
  };

  const whoWords = (q) => (q.where && q.where.name ? t('needs.whoFor', { name: q.agentName || '', where: q.where.name }) : t('needs.whoOnly', { name: q.agentName || '' }));

  const isLeadQuestion = (q) => {
    const member = memberOfAgent(q.agentId);
    return Boolean(member && member.role === 'lead');
  };

  const REST_MS = 1000;
  const CLOSED = ['ok', 'taken', 'gone'];
  const ANSWER_WORDS = { taken: 'needs.closedElsewhere', gone: 'needs.closedElsewhere', refused: 'needs.notAllowed' };

  const paintCards = () => cards.forEach(({ id, buttons }) => buttons.forEach((button) => { button.disabled = Boolean(resting) || answering.has(id); }));

  /* The next question stands where the one before stood, so for a moment it takes no press that was meant for that one. */
  const restCards = () => {
    clearTimeout(resting);
    resting = setTimeout(() => {
      resting = 0;
      paintCards();
    }, REST_MS);
    paintCards();
  };

  const setNote = (where, key, params = {}) => {
    if (where === 'talk') say(byId('talk-message'), key, params);
    else needsNote = key ? { key, params } : null;
    if (view === 'needs') renderNeeds();
  };

  const focusCard = (where) => {
    const card = cards.get(where);
    (card ? card.title : byId(where === 'talk' ? 'talk-log' : 'needs-title')).focus();
  };

  /* The card is locked while its answer is on its way. A question that stays open keeps its card, with the words in it. */
  const sendAnswer = async (q, where, call, wordsFor) => {
    const id = q.proposalId;
    if (resting || answering.has(id)) return;
    const pressed = document.activeElement;
    answering.add(id);
    paintCards();
    const res = (await tried(call)) || {};
    answering.delete(id);
    const closed = CLOSED.includes(res.outcome);
    if (closed) {
      questionUi.delete(id);
      restCards();
    } else paintCards();
    setNote(where, wordsFor(res));
    if (where === 'talk') renderTalk();
    if (view !== (where === 'talk' ? 'team' : 'needs') || !focusLost()) return;
    if (closed || !pressed) focusCard(where);
    else pressed.focus();
  };

  const answer = (q, yes, where) => sendAnswer(q, where, () => window.agents.answerQuestion(q.proposalId, yes), (res) => {
    if (res.outcome === 'ok') return yes ? 'needs.done' : 'needs.declined';
    return ANSWER_WORDS[res.outcome] || 'needs.failedAnswer';
  });

  const changeQueuedKey = () => {
    const jobs = current.jobs || {};
    const canWork = current.phase === 'connected' && !jobs.paused && !['off', 'notReady', 'resting'].includes(jobs.phase);
    return canWork ? 'needs.changeWorking' : 'needs.changeLater';
  };

  const sendChange = (q, field, where) => {
    const words = field.value;
    if (!words.trim()) {
      field.focus();
      return setNote(where, 'needs.wordsEmpty');
    }
    return sendAnswer(q, where, () => window.agents.changeQuestion(q.proposalId, words), (res) => {
      if (res.outcome === 'ok') return res.queued ? changeQueuedKey() : 'needs.changed';
      if (res.outcome === 'refused' && res.code === 'words') return 'needs.wordsEmpty';
      return res.key || ANSWER_WORDS[res.outcome] || 'needs.failedAnswer';
    });
  };

  /* One question in full: who asks, where it goes, whether it can be undone, then yes, change it, no. */
  const questionCard = (q, where) => {
    const id = q.proposalId;
    const ui = questionUi.get(id) || { changing: false, words: '' };
    const base = `q-${where}-${id}`;
    const compact = where === 'talk';
    const body = TeamView.questionBody(q);
    const title = el(compact ? 'h3' : 'h2', { className: 'question__title', id: `${base}-title`, tabindex: '-1', 'data-focus': `title-${id}`, text: q.title || q.text || '' });
    const yes = el('button', { className: 'btn btn--primary', type: 'button', 'data-focus': `yes-${id}`, 'aria-describedby': `${base}-undo`, text: t(yesKey(q.yesKind)) });
    const change = el('button', { className: 'btn', type: 'button', 'data-focus': `change-${id}`, 'aria-expanded': String(ui.changing), text: t('needs.change') });
    const no = el('button', { className: 'btn', type: 'button', 'data-focus': `no-${id}`, text: t('needs.no') });
    const buttons = [yes, change, no];
    yes.addEventListener('click', () => answer(q, true, where));
    no.addEventListener('click', () => answer(q, false, where));
    change.addEventListener('click', () => {
      questionUi.set(id, { ...ui, changing: !ui.changing });
      if (where === 'talk') renderTalk();
      else renderNeeds();
      const field = byId(`${base}-words`);
      if (field) field.focus();
    });
    let changeForm = null;
    if (ui.changing) {
      const field = el('input', { className: 'field', id: `${base}-words`, type: 'text', maxlength: '2000', autocomplete: 'off', 'data-focus': `words-${id}`, placeholder: t('needs.changeLabel') });
      field.value = ui.words;
      field.addEventListener('input', () => { ui.words = field.value; });
      const send = el('button', { className: 'btn', type: 'submit', 'data-focus': `send-${id}`, text: t('needs.changeSend') });
      buttons.push(send);
      changeForm = el('form', { className: 'question__change', novalidate: true }, [
        el('label', { className: 'sr-only', for: `${base}-words`, text: t('needs.changeLabel') }),
        field,
        send,
      ]);
      changeForm.addEventListener('submit', (event) => {
        event.preventDefault();
        sendChange(q, field, where);
      });
    }
    const node = el('section', { className: `question${compact ? ' question--compact' : ''}`, 'aria-labelledby': `${base}-title` }, [
      el('div', { className: 'question__head' }, [
        avatarNode(q.agentName, { lead: isLeadQuestion(q), size: compact ? 'sm' : '', mood: 'asking', live: true }),
        el('p', { className: 'question__who', text: whoWords(q) }),
      ]),
      title,
      el('p', { className: 'question__where', text: whereWords(q.where) }),
      body ? el('div', { className: 'question__text', text: body }) : null,
      q.why ? el('p', { className: 'question__why', text: t('needs.why', { why: q.why }) }) : null,
      el('p', { className: `question__undo${q.undoable ? '' : ' question__undo--no'}`, id: `${base}-undo` }, [
        Icons.icon(q.undoable ? 'arrow-back-up' : 'alert-triangle'), el('span', { text: t(q.undoable ? 'needs.undoable' : 'needs.notUndoable') }),
      ]),
      changeForm,
      el('div', { className: 'actions question__actions' }, [yes, change, no]),
    ]);
    return { id, node, title, buttons };
  };

  /* Drawn again only when something in it changed, so what the person types in it stays. */
  const drawCard = (where, box, q) => {
    const before = cards.get(where);
    if (!q) {
      const inside = box.contains(document.activeElement);
      cards.delete(where);
      box.replaceChildren();
      if (inside) focusCard(where);
      return;
    }
    const key = JSON.stringify([q.proposalId, Boolean((questionUi.get(q.proposalId) || {}).changing), isLeadQuestion(q)]);
    if (before && before.key === key) return;
    const card = questionCard(q, where);
    cards.set(where, { ...card, key });
    redrawKeepingFocus(box, [card.node], `title-${card.id}`);
    if (before && before.id !== card.id) restCards();
    else paintCards();
  };

  /* Named as in AlianHub: the Inbox's "Needs your approval", one question at a time. */
  const renderNeeds = () => {
    const questions = current.questions || { phase: 'idle', list: [] };
    const list = questionsNow();
    const count = list.length;
    byId('needs-count').textContent = count ? String(count) : '';
    byId('needs-count').hidden = !count;
    let status = needsNote;
    if (!status && questions.phase === 'loading') status = { key: 'needs.loading' };
    if (!status && questions.phase === 'failed') status = { key: 'needs.failed' };
    if (!status && !count && questions.phase === 'ok') status = { key: 'needs.noneBody' };
    showMessage(byId('needs-status'), status);
    byId('needs-retry').hidden = questions.phase !== 'failed';
    if (!list.some((q) => q.proposalId === needsPick)) needsPick = count ? list[0].proposalId : null;
    drawCard('needs', byId('needs-one'), list.find((q) => q.proposalId === needsPick));
    const key = JSON.stringify([list.map((q) => [q.proposalId, isLeadQuestion(q)]), needsPick]);
    const listNode = byId('needs-list');
    if (listNode.dataset.key === key) return;
    listNode.dataset.key = key;
    redrawKeepingFocus(listNode, list.map((q) => {
      const picked = q.proposalId === needsPick;
      const item = el('button', { className: `needs__item${picked ? ' needs__item--on' : ''}`, type: 'button', 'data-focus': `pick-${q.proposalId}`, 'aria-pressed': String(picked), 'aria-label': t('needs.open', { title: q.title || '', who: whoWords(q) }) }, [
        avatarNode(q.agentName, { lead: isLeadQuestion(q), mood: 'asking' }),
        el('span', { className: 'needs__item-text', 'aria-hidden': 'true' }, [
          el('span', { className: 'needs__item-title', text: q.title || q.text || '' }),
          el('span', { className: 'needs__item-who', text: whoWords(q) }),
        ]),
      ]);
      item.addEventListener('click', () => {
        needsPick = q.proposalId;
        needsNote = null;
        cards.delete('needs');
        renderNeeds();
      });
      return el('li', {}, [item]);
    }));
  };

  const renderBadge = (state) => {
    const count = (state.questions && state.questions.count) || 0;
    const badge = byId('needs-badge');
    badge.hidden = !count;
    badge.textContent = count > 9 ? '9+' : String(count);
    const nav = byId('nav-needs');
    if (count) nav.setAttribute('aria-label', t(count === 1 ? 'nav.inboxCountOne' : 'nav.inboxCountMany', { name: t('nav.inbox'), count }));
    else nav.removeAttribute('aria-label');
  };

  /* Talk to your team. */
  const recipients = () => {
    const team = teamList().find((item) => idOf(item) === viewTeamId) || teamList().find((item) => idOf(item) === liveTeamId());
    const members = team && Array.isArray(team.agents) ? team.agents : [];
    if (members.length) return members.map((m) => (m.role === 'lead' ? { value: 'lead', name: t('talk.lead') } : { value: idOf(m), name: m.name || '' }));
    const roster = rosterNow();
    if (roster.length === 1 && !liveTeamId()) return [{ value: 'lead', name: roster[0].name || t('talk.lead') }];
    return roster.map((m) => (m.role === 'lead' ? { value: 'lead', name: t('talk.lead') } : { value: m.agentId, name: m.name || '' }));
  };

  const renderTalkTo = () => {
    const select = byId('talk-to');
    const options = recipients();
    const key = JSON.stringify(options);
    if (select.dataset.key === key) return;
    const chosen = select.value;
    select.dataset.key = key;
    select.replaceChildren(...(options.length ? options : [{ value: 'lead', name: t('talk.lead') }]).map((o) => el('option', { value: o.value, 'data-name': o.name, text: o.name })));
    if (options.some((o) => o.value === chosen)) select.value = chosen;
  };

  const GROUP_MS = 5 * 60 * 1000;
  const chatWordsKept = new Map();

  const applyTalk = (snapshot) => {
    if (!snapshot) return;
    if (snapshot.cleared) {
      talkByKey.clear();
      talkAsked.clear();
    }
    if (typeof snapshot.key === 'string') talkByKey.set(snapshot.key, Array.isArray(snapshot.entries) ? snapshot.entries : []);
    talkSnap = snapshot;
  };

  /* One conversation per team: the one for the team on screen, or for the agent working alone. */
  const shownTalkKey = () => (live && live.info ? TeamView.talkKey(live.info) : String(viewTeamId || liveTeamId() || ''));

  const talkOf = (key) => {
    if (talkByKey.has(key)) return talkByKey.get(key);
    if (!talkAsked.has(key)) {
      talkAsked.add(key);
      window.agents.talkState(key).then((snapshot) => {
        if (!snapshot || snapshot.key !== key) return;
        if (!talkByKey.has(key)) talkByKey.set(key, Array.isArray(snapshot.entries) ? snapshot.entries : []);
        if (view === 'team' && shownTalkKey() === key) renderTalk();
      }).catch(() => talkAsked.delete(key));
    }
    return [];
  };

  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

  const chatTime = (at) => (sameDay(at, Date.now()) ? timeOf(at) : t('talk.dayTime', { day: new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' }), time: timeOf(at) }));

  const formatted = (text) => ChatText.render(document, text, { onLink: (href) => window.agents.openLink(href), picture: (alt) => t('talk.picture', { name: alt }) });

  /* A reply is built once and kept, so a long conversation isn't read again at every step. */
  const chatWords = (entry) => {
    const kept = chatWordsKept.get(entry.id);
    if (kept && kept.text === entry.text) return kept.node;
    const node = formatted(entry.text);
    chatWordsKept.set(entry.id, { text: entry.text, node });
    return node;
  };

  const speakerOf = (entry) => (entry && entry.from === 'agent' ? String(entry.agentKey || entry.agentName || '') : null);

  const sameSpeaker = (before, entry) => Boolean(before) && speakerOf(before) !== null && speakerOf(before) === speakerOf(entry) && entry.at - before.at < GROUP_MS;

  /* You on the right in a filled bubble; each agent on the left with its face and name, shown once for messages in a row. */
  const entryNode = (entry, before) => {
    const time = el('span', { className: 'say__time', text: chatTime(entry.at) });
    if (entry.from === 'job') {
      const params = { time: chatTime(entry.at), what: entry.what };
      return el('p', { className: 'say-job' }, [el('span', { className: 'say-job__text', text: t(entry.what ? 'talk.newJobWhat' : 'talk.newJob', params) })]);
    }
    if (entry.from === 'app') return el('p', { className: 'say-note', text: entry.text });
    if (entry.from === 'person') {
      const toHelper = entry.to && entry.to.name && entry.to.lead === false;
      return el('div', { className: 'say say--you' }, [el('div', { className: 'say__body' }, [
        toHelper ? el('p', { className: 'say__who', text: t('talk.toWhom', { name: entry.to.name }) }) : el('span', { className: 'sr-only', text: t('talk.you') }),
        el('div', { className: 'say__bubble', text: entry.text }),
        time,
      ])]);
    }
    const agent = live && live.team.agents.get(entry.agentKey);
    const name = agent ? agent.name : entry.agentName || '';
    const grouped = sameSpeaker(before, entry);
    return el('div', { className: `say${grouped ? ' say--more' : ''}` }, [
      grouped ? el('span', { className: 'say__gap', 'aria-hidden': 'true' }) : avatarNode(name, { lead: Boolean(agent ? agent.lead : entry.agentKey === 'lead'), size: 'sm' }),
      el('div', { className: 'say__body' }, [
        el(grouped ? 'span' : 'p', { className: grouped ? 'sr-only' : 'say__who', text: name }),
        el('div', { className: 'say__bubble' }, [chatWords(entry)]),
        time,
      ]),
    ]);
  };

  const renderTalk = () => {
    if (!current) return;
    renderTalkTo();
    const log = byId('talk-log');
    if (!talkParts.entries) {
      talkParts.entries = el('div', { className: 'talk__entries chat' });
      talkParts.ask = el('div', { className: 'talk__ask' });
      log.replaceChildren(talkParts.entries, talkParts.ask);
    }
    const nearEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    const liveJob = isLiveJob();
    const key = shownTalkKey();
    const shown = talkOf(key);
    const ids = new Set(shown.map((entry) => entry.id));
    [...chatWordsKept.keys()].forEach((id) => { if (!ids.has(id)) chatWordsKept.delete(id); });
    const waiting = liveJob && key === talkSnap.jobKey && Boolean(talkSnap.awaitingReply);
    const asking = talkSnap.asking && talkSnap.asking.key === key ? talkSnap.asking.name : null;
    const from = [shown, live && live.team, live && live.team.agents.size, waiting, asking, new Date(Date.now()).toDateString()];
    if (from.some((part, n) => part !== talkParts.drawnFrom[n])) {
      talkParts.drawnFrom = from;
      redrawKeepingFocus(talkParts.entries, () => [
        ...shown.map((entry, n) => entryNode(entry, shown[n - 1])),
        waiting ? el('p', { className: 'talk__waiting', text: t('talk.waitingReply') }) : null,
        asking === null ? null : el('p', { className: 'talk__waiting', text: t('talk.freeWaiting', { name: asking }) }),
      ]);
    }
    drawCard('talk', talkParts.ask, liveJob ? questionsNow().find((q) => q.runId === live.runId) : null);
    if (nearEnd) log.scrollTop = log.scrollHeight;
  };

  const TALK_WORDS = { empty: 'talk.empty', tooLong: 'talk.tooLong', refused: 'talk.app.giveFailed', failed: 'talk.app.giveFailed' };

  const NOT_TAKEN = ['empty', 'tooLong', 'refused', 'failed', 'noJob', 'oneAtATime', 'notYet'];

  /* The form is locked until the words are sent, and its field is free at once for the next ones. */
  const sendField = async (fieldId, buttonId, call) => {
    const field = byId(fieldId);
    const button = byId(buttonId);
    const words = field.value;
    if (button.disabled) return null;
    button.disabled = true;
    field.value = '';
    const res = (await tried(() => call(words))) || { outcome: 'failed' };
    button.disabled = false;
    return { ...res, back: NOT_TAKEN.includes(res.outcome) ? words : '' };
  };

  const putBack = (field, words) => {
    field.value = [words, field.value].filter(Boolean).join(' ');
  };

  const talkTo = () => {
    const select = byId('talk-to');
    const option = select.selectedOptions && select.selectedOptions[0];
    return [select.value || 'lead', viewTeamId || liveTeamId(), option ? option.dataset.name : ''];
  };

  const sayTalk = (res) => say(byId('talk-message'), TALK_WORDS[res.outcome] ? res.key || TALK_WORDS[res.outcome] : null);

  const sendTalk = async () => {
    const field = byId('talk-text');
    const [to, teamId, name] = talkTo();
    const res = await sendField('talk-text', 'talk-send', (words) => window.agents.talk(to, words, teamId, name));
    if (!res) return;
    putBack(field, res.back);
    sayTalk(res);
    if (view === 'team' && (focusLost() || res.outcome === 'empty')) field.focus();
  };

  const sendQuick = async (button, kind) => {
    button.disabled = true;
    const res = (await tried(() => window.agents.talkQuick(kind, ...talkTo()))) || { outcome: 'failed' };
    button.disabled = false;
    sayTalk(res);
    if (view === 'team' && focusLost()) button.focus();
  };

  /* One agent up close. */
  const openCloseUp = (key) => {
    const field = byId('closeup-tell');
    tellDrafts.set(closeKey, field.value);
    field.value = tellDrafts.get(key) || '';
    closeKey = key;
    closeSnap = null;
    askingStopAgent = false;
    byId('closeup-message').hidden = true;
    go('closeUp');
    loadCloseUp();
  };

  const loadCloseUp = async () => {
    const key = closeKey;
    const snap = await window.agents.closeUp(key);
    if (key !== closeKey) return;
    closeSnap = snap;
    if (view === 'closeUp') renderCloseUp();
  };

  const queueCloseUp = () => {
    if (closeQueued) return;
    closeQueued = true;
    requestAnimationFrame(() => {
      closeQueued = false;
      loadCloseUp();
    });
  };

  const closeName = () => {
    const known = (live && live.team.agents.get(closeKey)) || rosterNow().find((m) => m.key === closeKey);
    return (known && known.name) || t(closeKey === 'lead' ? 'talk.lead' : 'team.extraHelper');
  };

  const renderCloseUp = () => {
    const agent = live && live.team.agents.get(closeKey);
    const name = closeName();
    const lead = Boolean(agent ? agent.lead : closeKey === 'lead');
    byId('closeup-title').textContent = name;
    byId('closeup-line').textContent = agent ? t(agent.line.key, agent.line.params) : t('closeUp.noJob');
    const mood = agent ? agent.mood : 'asleep';
    const faceKey = JSON.stringify([name, lead]);
    const faceBox = byId('closeup-face');
    if (faceBox.dataset.key !== faceKey) {
      faceBox.dataset.key = faceKey;
      faceBox.replaceChildren(avatarNode(name, { lead, size: 'lg', mood, live: true }));
    }
    Faces.paint(faceBox.firstChild, mood);
    if (byId('closeup-mood').dataset.mood !== mood) {
      byId('closeup-mood').dataset.mood = mood;
      byId('closeup-mood').replaceChildren(statusNode(mood));
    }
    const snap = closeSnap || { texts: [], opened: [], steps: [], canStop: false, stopped: false };
    byId('closeup-paper-title').textContent = t('closeUp.writing', { name });
    const texts = snap.texts.slice(-6).map((item) => item.text);
    const paperKey = JSON.stringify(texts);
    const paper = byId('closeup-text');
    if (paper.dataset.key !== paperKey) {
      paper.dataset.key = paperKey;
      if (texts.length) paper.replaceChildren(...texts.map(formatted));
      else paper.textContent = t('closeUp.nothingYet');
    }
    byId('closeup-desk').replaceChildren(...(snap.opened.length
      ? snap.opened.map((thing) => el('li', { className: 'desk__item', text: thing }))
      : [el('li', { className: 'desk__none', text: t('closeUp.deskEmpty') })]));
    byId('closeup-did').replaceChildren(...(snap.steps.length
      ? snap.steps.map((step) => el('li', { className: 'did__item' }, [Icons.icon('check'), el('span', { text: t(step.key, step.params) })]))
      : [el('li', { className: 'row__body', text: t('closeUp.didNone') })]));
    const tell = byId('closeup-tell');
    const tellWords = lead ? t('closeUp.tellLead') : t('closeUp.tell', { name });
    tell.setAttribute('placeholder', tellWords);
    byId('closeup-tell-label').textContent = tellWords;
    const stop = byId('closeup-stop');
    if (!snap.canStop) askingStopAgent = false;
    stop.hidden = lead || !snap.canStop || askingStopAgent;
    stop.textContent = t('closeUp.stop', { name });
    byId('closeup-stop-ask').hidden = !askingStopAgent;
    byId('closeup-stop-text').textContent = t('closeUp.stopAsk', { name });
    byId('closeup-stop-yes').textContent = t('closeUp.stopYes', { name });
  };

  const TOLD_WORDS = { passOn: 'talk.app.passOn', queued: 'talk.app.queued', notYet: 'talk.app.notYet', noJob: 'talk.app.noJob', oneAtATime: 'talk.app.freeOneAtATime', given: 'talk.app.given', sent: 'talk.waitingReply' };

  const tellCloseUp = async () => {
    const key = closeKey;
    const field = byId('closeup-tell');
    const member = rosterNow().find((m) => m.key === key);
    const lead = key === 'lead' || (member && member.role === 'lead');
    const name = closeName();
    const res = await sendField('closeup-tell', 'closeup-send', (words) => window.agents.talk(lead ? 'lead' : (member && member.agentId) || '', words, liveTeamId(), name));
    if (!res) return;
    if (key !== closeKey) {
      if (res.back) tellDrafts.set(key, res.back);
      return;
    }
    putBack(field, res.back);
    const failed = TALK_WORDS[res.outcome] && (res.key || TALK_WORDS[res.outcome]);
    const other = res.outcome === 'oneAtATime' && talkSnap.asking;
    say(byId('closeup-message'), failed || TOLD_WORDS[res.outcome] || null, { name: other ? other.name : name });
    if (view === 'closeUp' && focusLost()) field.focus();
  };

  const stopCloseUp = async () => {
    askingStopAgent = false;
    const name = closeName();
    const res = await window.agents.stopAgent(closeKey);
    say(byId('closeup-message'), res && res.outcome === 'stopped' ? 'talk.app.stopped' : 'talk.app.stopFailed', { name });
    await loadCloseUp();
    byId('closeup-tell').focus();
  };

  /* Connectors: every app AlianHub offers, and which agents may use each. */
  const loadApps = async () => {
    if (!apps.apps.length) apps = { ...apps, phase: 'loading' };
    renderApps();
    const res = await window.agents.apps();
    apps = res && res.outcome === 'ok' ? { phase: 'ok', agents: res.agents, apps: res.apps } : { ...apps, phase: 'failed' };
    renderApps();
  };

  const APP_STATUSES = ['ok', 'not_connected', 'broken', 'unreachable', 'role_blocked', 'approval_needed'];

  const appStatusWords = (app) => {
    if (app.later) return t('apps.status.later');
    return t(APP_STATUSES.includes(app.status) ? `apps.status.${app.status}` : 'apps.status.other');
  };

  const switchApp = async (app, agent, { on = !agent.on, reads = false, focus = `[data-switch="${agent.agentId}"]` } = {}) => {
    const res = await window.agents.switchApp(agent.agentId, app.key, on, reads);
    const outcome = res && res.outcome;
    if (outcome === 'ok' && res.app) {
      Object.assign(agent, { on: res.app.on === true, partly: res.app.partly === true, readsOnly: res.app.readsOnly === true });
      appNote = res.waiting ? { key: 'apps.waiting' } : { key: `apps.saved.${Connectors.useOf(agent, app)}`, params: { agent: agent.name, app: app.name } };
    } else if (res && res.code === 'no_tools') appNote = { key: 'apps.noTools', params: { app: app.name } };
    else if (res && res.code === 'no_reads') appNote = { key: 'apps.noReads', params: { app: app.name } };
    else if (outcome === 'refused' || outcome === 'gone') appNote = { key: 'apps.refused' };
    else appNote = { key: 'apps.failedSwitch' };
    renderApps();
    if (view !== 'apps' || !focusLost()) return;
    const again = document.querySelector(focus) || document.querySelector(`[data-switch="${agent.agentId}"]`);
    if (again) again.focus();
  };

  const appMark = (name) => el('span', { className: 'app-logo__mark', text: String(name || '?').trim().charAt(0).toUpperCase() });

  const appLogo = (app, size = '') => {
    const src = app.later ? '' : Connectors.logoOf(app.key);
    return el('span', { className: `app-logo${size ? ` app-logo--${size}` : ''}`, 'aria-hidden': 'true' }, [
      src ? el('img', { className: 'app-logo__img', src, alt: '' }) : appMark(app.name),
    ]);
  };

  const usedByWords = (app) => {
    const count = (app.agents || []).filter((agent) => agent.on).length;
    if (!count) return t('apps.usedByNone');
    return t(count === 1 ? 'apps.usedByOne' : 'apps.usedByMany', { count });
  };

  const appRow = (app, picked) => {
    const sub = app.status === 'ok' && !app.later ? usedByWords(app) : appStatusWords(app);
    const button = el('button', { className: `app-row${picked ? ' app-row--on' : ''}`, type: 'button', 'data-focus': `pick-${app.key}`, 'aria-pressed': String(picked), 'aria-label': t('apps.pick', { app: `${app.name}, ${sub}` }) }, [
      appLogo(app),
      el('span', { className: 'app-row__text', 'aria-hidden': 'true' }, [
        el('span', { className: 'app-row__name', text: app.name || '' }),
        el('span', { className: 'app-row__sub', text: sub }),
      ]),
    ]);
    button.addEventListener('click', () => {
      appPick = app.key;
      appNote = null;
      appToolsOpen = false;
      renderApps();
      const shown = byId('apps-detail');
      // Beside the list the picked app stays in view by itself; under it, in a narrow window, it has to be brought there.
      if (window.getComputedStyle(shown).getPropertyValue('position') !== 'sticky') shown.scrollIntoView({ block: 'start' });
    });
    return el('li', {}, [button]);
  };

  const fixedRow = (key) => el('li', {}, [el('div', { className: 'app-row app-row--fixed' }, [
    el('span', { className: 'app-logo', 'aria-hidden': 'true' }, [appMark(t(`apps.${key}`))]),
    el('span', { className: 'app-row__text' }, [
      el('span', { className: 'app-row__name', text: t(`apps.${key}`) }),
      el('span', { className: 'app-row__sub', text: t(`apps.${key}Sub`) }),
    ]),
  ])]);

  const appGroup = (key, rows, { count = null, empty = '' } = {}) => {
    if (!rows.length && !empty) return null;
    return el('section', { className: 'app-group', 'aria-labelledby': `apps-group-${key}` }, [
      el('h2', { className: 'app-group__title', id: `apps-group-${key}`, text: count === null ? t(`apps.groups.${key}`) : t('apps.groups.counted', { group: t(`apps.groups.${key}`), count }) }),
      rows.length ? el('ul', { className: 'app-rows' }, rows) : el('p', { className: 'app-group__empty', text: empty }),
    ]);
  };

  const opener = (app, { place = 'app', words = 'apps.openInAlianHub', label = 'apps.openInAlianHubLabel', primary = false } = {}) => {
    const button = el('button', { className: `btn btn--small${primary ? ' btn--primary' : ''} apps__open`, type: 'button', 'data-focus': 'open', 'aria-label': t(label, { app: app.name || '' }) }, [
      Icons.icon('external-link'), el('span', { text: t(words) }),
    ]);
    button.addEventListener('click', async () => {
      const opened = await window.agents.openInAlianHub(place, place === 'app' ? app.key : '');
      appNote = opened && opened.ok ? null : { key: 'apps.openFailed' };
      renderApps();
    });
    return button;
  };

  const whoRow = (app, agent) => {
    const labelId = `app-${app.key}-${agent.agentId}`;
    const sw = el('button', {
      className: 'switch', type: 'button', role: 'switch', 'aria-checked': String(agent.on === true), 'aria-labelledby': labelId,
      'aria-disabled': app.later ? 'true' : null, 'data-switch': agent.agentId, 'data-focus': `switch-${agent.agentId}`,
    }, [el('span', { className: 'switch__knob', 'aria-hidden': 'true' })]);
    if (app.later) sw.disabled = true;
    else sw.addEventListener('click', () => switchApp(app, agent));
    const other = app.later ? '' : Connectors.otherChoice(agent, app);
    const choice = other ? el('button', {
      className: 'who__choice', type: 'button', 'data-reads': agent.agentId, 'data-focus': `reads-${agent.agentId}`, text: t(`apps.choice.${other}`),
      'aria-label': t(`apps.choice.${other}Label`, { agent: agent.name || '', app: app.name || '' }),
    }) : null;
    if (choice) choice.addEventListener('click', () => switchApp(app, agent, { on: true, reads: other === 'readsOnly', focus: `[data-reads="${agent.agentId}"]` }));
    return el('li', { className: 'who' }, [
      avatarNode(agent.name, { tone: agent.on ? '' : 'off' }),
      el('div', { className: 'row__text' }, [
        el('span', { className: 'row__title', id: labelId, text: agent.name || '' }),
        el('span', { className: 'sr-only', text: t('apps.switchLabel', { agent: agent.name || '', app: app.name || '' }) }),
        el('span', { className: 'row__body', text: t(`apps.use.${Connectors.useOf(agent, app)}`) }),
        choice,
      ]),
      sw,
    ]);
  };

  const toolRow = (tool) => el('li', { className: 'tool' }, [
    el('span', { className: 'tool__text' }, [
      el('span', { className: 'tool__name', text: Connectors.toolTitle(tool) }),
      tool.live && tool.description ? el('span', { className: 'tool__about', text: tool.description }) : null,
    ]),
    el('span', { className: `tool__kind${tool.kind === Connectors.READ ? '' : ' tool__kind--change'}`, text: t(tool.kind === Connectors.READ ? 'apps.reads' : 'apps.changes') }),
  ]);

  const toolsPart = (app) => {
    const tools = app.tools || [];
    const { changes } = Connectors.kindsOf(app);
    const shown = appToolsOpen ? tools : tools.slice(0, Connectors.TOOLS_SHOWN);
    let more = null;
    if (tools.length > Connectors.TOOLS_SHOWN) {
      more = el('button', { className: 'btn btn--small apps__more', type: 'button', id: 'apps-more', 'data-focus': 'more', 'aria-expanded': String(appToolsOpen), text: appToolsOpen ? t('apps.showFewer') : t('apps.showAll', { count: tools.length }) });
      more.addEventListener('click', () => {
        appToolsOpen = !appToolsOpen;
        renderApps();
        byId('apps-more').focus();
      });
    }
    return [
      el('h3', { className: 'apps__who-title', text: t('apps.toolsTitle') }),
      changes ? el('p', { className: 'card__note', text: t('apps.changesAsk') }) : null,
      tools.length ? el('ul', { className: 'tools' }, shown.map(toolRow)) : el('p', { className: 'card__body', text: t('apps.noToolsYet') }),
      more,
    ];
  };

  const appDetail = (app) => {
    const note = el('p', { className: 'message', role: 'status', text: appNote ? t(appNote.key, appNote.params || {}) : '' });
    const head = el('div', { className: 'app-head' }, [
      appLogo(app, 'large'),
      el('div', {}, [el('h2', { className: 'page__title', text: app.name || '' }), el('p', { className: 'card__body', text: appStatusWords(app) })]),
    ]);
    const whos = () => {
      const rows = (app.agents || []).map((agent) => whoRow(app, agent));
      return [
        el('h3', { className: 'apps__who-title', text: t('apps.whoTitle') }),
        rows.length ? el('ul', { className: 'whos' }, rows) : el('p', { className: 'card__body', text: t('apps.noAgents') }),
      ];
    };
    if (app.later) return [head, el('p', { className: 'message', text: t('apps.laterBody') }), ...whos(), note];
    if (app.status !== 'ok') {
      return [
        head,
        el('p', { className: 'card__body', text: t('apps.connectBody', { app: app.name || '' }) }),
        opener(app, { words: 'apps.connect', label: 'apps.connectLabel', primary: true }),
        note,
      ];
    }
    return [
      head,
      app.custom ? opener(app, { place: 'connectors' }) : opener(app),
      app.custom && Array.isArray(app.servers) && app.servers.length ? el('p', { className: 'card__body', text: t('apps.servers', { names: app.servers.join(', ') }) }) : null,
      ...whos(),
      note,
      ...toolsPart(app),
      el('p', { className: 'card__note', text: t('apps.addInAlianHub') }),
    ];
  };

  const renderApps = () => {
    if (view !== 'apps') return;
    const groups = Connectors.groupsOf(apps.apps, appWords);
    const found = groups.connected.length + groups.notConnected.length + groups.later.length;
    let status = null;
    if (apps.phase === 'loading') status = { key: 'apps.loading' };
    else if (apps.phase === 'failed') status = { key: 'apps.failed' };
    else if (apps.phase === 'ok' && !apps.apps.some((a) => !a.later)) status = { key: 'apps.none' };
    else if (apps.phase === 'ok' && !found) status = { key: 'apps.noMatch', params: { words: appWords.trim() } };
    showMessage(byId('apps-status'), status);
    byId('apps-retry').hidden = apps.phase !== 'failed';
    if (!apps.apps.some((a) => a.key === appPick)) appPick = (Connectors.groupsOf(apps.apps).connected[0] || apps.apps[0] || {}).key || null;
    const row = (app) => appRow(app, app.key === appPick);
    redrawKeepingFocus(byId('apps-list'), [
      appWords.trim() ? null : appGroup('fixed', [fixedRow('alianhub'), fixedRow('folder')]),
      appGroup('connected', groups.connected.map(row), { count: groups.connected.length, empty: appWords.trim() ? '' : t('apps.connectedNone') }),
      appGroup('notConnected', groups.notConnected.map(row), { count: groups.notConnected.length }),
      appGroup('later', groups.later.map(row)),
    ]);
    const app = apps.apps.find((a) => a.key === appPick);
    redrawKeepingFocus(byId('apps-detail'), app ? appDetail(app) : [el('p', { className: 'card__note', text: t('apps.addInAlianHub') })]);
  };

  /* Skills: AlianHub's skill library, which of your agents have each skill, and a skill in words written or changed here. */
  let skillsLib = { phase: 'idle', skills: [], rights: { write: false, changeAny: false } };
  let skillPick = null;
  let skillNote = null;
  let skillForm = null;
  let skillAsking = null;
  let skillSwitching = null;
  let skillsDrawn = '';

  const rightsOf = (answer) => ({ write: Boolean(answer && answer.rights && answer.rights.write), changeAny: Boolean(answer && answer.rights && answer.rights.changeAny) });

  const libraryOf = (answer) => (answer && Array.isArray(answer.skills) ? answer.skills : []).filter((skill) => skill && typeof skill.key === 'string');

  const myAgents = () => agentList().filter((agent) => agent.mine && agent.heldBack !== 'deleted');

  const drawnFrom = () => JSON.stringify(myAgents().map((agent) => [String(agent._id), agent.name, agent.mayEdit === true, agent.editBlock || '', (agent.skills || []).map((skill) => [skill.key, skill.enabled !== false])]));

  const numberWords = (count) => new Intl.NumberFormat().format(count);

  const readSkills = async () => {
    const answer = await window.agents.listSkills();
    skillsLib = answer && answer.outcome === 'ok' ? { phase: 'ok', skills: libraryOf(answer), rights: rightsOf(answer) } : { ...skillsLib, phase: 'failed' };
  };

  const loadSkills = async () => {
    if (!skillsLib.skills.length) skillsLib = { ...skillsLib, phase: 'loading' };
    renderSkills();
    await readSkills();
    renderSkills();
  };

  const agentCountWords = (skill) => {
    const count = Skills.countOf(skill, myAgents());
    if (!count) return t('skills.agentsNone');
    return t(count === 1 ? 'skills.agentsOne' : 'skills.agentsMany', { count });
  };

  const skillMark = (size = '') => el('span', { className: `app-logo skill-mark${size ? ` app-logo--${size}` : ''}`, 'aria-hidden': 'true' }, [Icons.icon('book')]);

  const iconButton = ({ id = null, className = 'btn btn--small', icon = '', text, label = null, focus = null }, handler) => {
    const button = el('button', { className, type: 'button', id, 'aria-label': label, 'data-focus': focus }, [icon ? Icons.icon(icon) : null, el('span', { text })]);
    button.addEventListener('click', handler);
    return button;
  };

  const pickSkill = (key) => {
    if (skillForm && skillForm.from === 'page') closeSkillForm({ focus: false, keep: true });
    skillPick = key;
    skillNote = null;
    skillAsking = null;
    byId('skills-message').hidden = true;
    renderSkills();
    const shown = byId('skills-detail');
    shown.scrollTop = 0;
    if (window.getComputedStyle(shown).getPropertyValue('position') !== 'sticky') shown.scrollIntoView({ block: 'start' });
  };

  const skillListRow = (skill, picked) => {
    const status = Skills.statusOf(skill);
    const count = agentCountWords(skill);
    const said = [skill.name || skill.key, status ? t(`skills.status.${status}`) : '', count].filter(Boolean).join(', ');
    const button = el('button', {
      className: `app-row skill-pick${picked ? ' app-row--on' : ''}`, type: 'button', 'aria-pressed': String(picked), 'aria-label': t('skills.pick', { skill: said }), 'data-focus': `pick-${skill.key}`,
    }, [
      skillMark(),
      el('span', { className: 'app-row__text', 'aria-hidden': 'true' }, [
        el('span', { className: 'app-row__name', text: skill.name || skill.key }),
        skill.description ? el('span', { className: 'skill-pick__about', text: skill.description }) : null,
        status ? el('span', { className: `skill-pick__state skill-pick__state--${status}`, text: t(`skills.status.${status}`) }) : null,
      ]),
      el('span', { className: 'skill-pick__count', 'aria-hidden': 'true', text: count }),
    ]);
    button.addEventListener('click', () => pickSkill(skill.key));
    return el('li', {}, [button]);
  };

  const skillGroup = (key, rows, empty = '') => {
    if (!rows.length && !empty) return null;
    return el('section', { className: 'app-group', 'aria-labelledby': `skills-group-${key}` }, [
      el('h2', { className: 'app-group__title', id: `skills-group-${key}`, text: t('skills.groups.counted', { group: t(`skills.groups.${key}`), count: rows.length }) }),
      rows.length ? el('ul', { className: 'app-rows' }, rows) : el('p', { className: 'app-group__empty', text: empty }),
    ]);
  };

  const skillStateNote = (skill) => {
    const status = Skills.statusOf(skill);
    if (!status) return null;
    const reason = (skill.approval && skill.approval.reason) || t('skills.state.noReason');
    const key = status === 'declined' && Skills.mayChange(skill) ? 'skills.state.declinedYours' : `skills.state.${status}`;
    return el('p', { className: `skill-state skill-state--${status}`, text: t(key, { reason }) });
  };

  const skillOpener = (skill) => iconButton({
    className: 'btn btn--small apps__open', icon: 'external-link', text: t('skills.openInAlianHub'), label: t('skills.openInAlianHubLabel', { skill: skill.name || skill.key }), focus: 'open',
  }, async () => {
    const opened = await window.agents.openInAlianHub('skill', skill.key);
    skillNote = opened && opened.ok ? null : { key: 'skills.openFailed' };
    renderSkills();
  });

  const retireSkill = async (skill) => {
    byId('skill-retire-yes').disabled = true;
    byId('skill-retire-no').disabled = true;
    const res = await window.agents.retireSkill(skill.key);
    if (!res || res.outcome !== 'ok') {
      skillAsking = null;
      skillNote = { key: res && res.status === 403 ? 'skills.retireRefused' : 'skills.retireFailed' };
      renderSkills();
      byId('skill-retire').focus();
      return;
    }
    await readSkills();
    skillAsking = null;
    if (skillPick === skill.key) skillPick = null;
    skillNote = null;
    renderSkills();
    say(byId('skills-message'), 'skills.retired', { skill: skill.name || skill.key });
    byId('skills-title').focus();
  };

  const skillActions = (skill) => {
    const name = skill.name || skill.key;
    if (skillAsking === skill.key) {
      return el('div', { className: 'confirm confirm--light skill-retire', role: 'group', 'aria-labelledby': 'skill-retire-text' }, [
        el('p', { id: 'skill-retire-text', text: t('skills.retireAsk', { skill: name }) }),
        el('div', { className: 'actions' }, [
          iconButton({ id: 'skill-retire-yes', className: 'btn btn--danger', text: t('skills.retireYes'), focus: 'retire-yes' }, () => retireSkill(skill)),
          iconButton({ id: 'skill-retire-no', className: 'btn', text: t('skills.retireNo'), focus: 'retire-no' }, () => {
            skillAsking = null;
            renderSkills();
            byId('skill-retire').focus();
          }),
        ]),
      ]);
    }
    return el('div', { className: 'actions skill-actions' }, [
      iconButton({ id: 'skill-change', icon: 'pencil', text: t('skills.change'), label: t('skills.changeLabel', { skill: name }), focus: 'change' }, () => openSkillForm({ from: 'page', skill })),
      iconButton({ id: 'skill-retire', className: 'btn btn--small btn--ghost', text: t('skills.retire'), label: t('skills.retireLabel', { skill: name }), focus: 'retire' }, () => {
        skillAsking = skill.key;
        skillNote = null;
        renderSkills();
        byId('skill-retire-no').focus();
      }),
    ]);
  };

  const switchSkill = async (skill, agent, on) => {
    if (skillSwitching) return;
    const id = String(agent._id);
    const skills = Skills.skillsToSend(agent.skills || [], Skills.switchedOn(agent, skill, on), skillsLib.phase === 'ok' ? skillsLib.skills : null);
    skillSwitching = `${skill.key}:${id}`;
    skillNote = null;
    renderSkills();
    const saved = await window.agents.updateAgent(id, { skills });
    skillSwitching = null;
    const params = { agent: agent.name || '', skill: skill.name || skill.key };
    if (saved && saved.outcome === 'ok') {
      if (!saved.pendingRevision) agent.skills = skills;
      if (saved.pendingRevision) skillNote = { key: 'skills.switchWaits', params };
      else if (saved.waitsForApproval) skillNote = { key: 'agent.savedNotApproved' };
      else skillNote = { key: on ? 'skills.switchedOn' : 'skills.switchedOff', params };
    } else if (saved && saved.code === 'skill_risk') skillNote = { key: 'agent.skillRisk', params: { names: (saved.refusedSkills || []).join(', ') } };
    else if (saved && saved.code === 'skill_pc_only') skillNote = { key: 'skills.pcOnly', params };
    else if (saved && saved.skillsCantRun) skillNote = { key: 'skills.switchBroken', params };
    else if (saved && saved.status === 403) skillNote = { key: 'agent.saveRefused' };
    else skillNote = { key: 'skills.switchFailed' };
    renderSkills();
  };

  const skillWhoRow = (skill, agent, blocked) => {
    const id = String(agent._id);
    const name = agent.name || '';
    const has = Skills.hasIt(agent, skill);
    let agentWhy = null;
    if (!agent.mayEdit) agentWhy = agent.editBlock || 'maker';
    else if (!has && Skills.isFull(agent, skill)) agentWhy = 'full';
    const subId = `skill-who-${id}-sub`;
    const sw = el('button', {
      className: 'switch', type: 'button', role: 'switch', 'aria-checked': String(has), 'aria-label': t('skills.switchLabel', { agent: name, skill: skill.name || skill.key }),
      'aria-describedby': [subId, !has && blocked ? 'skills-blocked' : null].filter(Boolean).join(' '),
      'aria-disabled': skillSwitching === `${skill.key}:${id}` ? 'true' : null, 'data-focus': `switch-${id}`, 'data-agent': id,
    }, [el('span', { className: 'switch__knob', 'aria-hidden': 'true' })]);
    sw.disabled = Boolean(agentWhy) || (!has && Boolean(blocked));
    sw.addEventListener('click', () => switchSkill(skill, agent, !has));
    return el('li', { className: 'who' }, [
      avatarNode(name, { lead: isLeadAgent(agent), tone: agent.on === false ? 'off' : '' }),
      el('div', { className: 'row__text' }, [
        el('span', { className: 'row__title', text: name }),
        el('span', { className: `row__body${agentWhy ? ' row__body--why' : ''}`, id: subId, text: agentWhy ? t(`skills.agentWhy.${agentWhy}`) : t(has ? 'skills.has' : 'skills.hasNot') }),
      ]),
      sw,
    ]);
  };

  const skillDetail = (skill) => {
    const kind = Skills.kindOf(skill);
    const blocked = Skills.blockOf(skillsLib.skills, skill.key);
    const agents = myAgents();
    return [
      el('div', { className: 'app-head' }, [skillMark('large'), el('div', {}, [
        el('h2', { className: 'page__title', id: 'skill-title', tabindex: '-1', text: skill.name || skill.key }),
        el('p', { className: 'card__body', text: t(`skills.kind.${kind}`) }),
      ])]),
      el('p', { className: 'message', role: 'status', id: 'skill-note', text: skillNote ? t(skillNote.key, skillNote.params || {}) : '' }),
      skillStateNote(skill),
      el('h3', { className: 'apps__who-title', text: t('skills.forTitle') }),
      el('p', { className: 'skill-words', text: skill.description || t('skills.noAbout') }),
      kind === 'words' ? el('h3', { className: 'apps__who-title', text: t('skills.howTitle') }) : null,
      kind === 'words' ? el('p', { className: 'skill-words skill-words--how', text: skill.instructions || '' }) : null,
      kind === 'full' ? el('p', { className: 'card__note', text: t('skills.fullNote') }) : null,
      kind === 'full' ? skillOpener(skill) : null,
      kind === 'builtIn' ? el('p', { className: 'card__note', text: t('skills.builtInNote') }) : null,
      Skills.mayChange(skill) ? skillActions(skill) : null,
      el('h3', { className: 'apps__who-title', text: t('skills.whoTitle') }),
      blocked ? el('p', { className: 'card__note', id: 'skills-blocked', text: t(`skills.whyOff.${blocked}`) }) : null,
      agents.length ? el('ul', { className: 'whos' }, agents.map((agent) => skillWhoRow(skill, agent, blocked))) : el('p', { className: 'card__body', text: t('skills.noAgents') }),
    ];
  };

  const renderSkills = () => {
    if (view !== 'skills') return;
    const groups = Skills.groupsOf(skillsLib.skills);
    const ready = skillsLib.phase === 'ok';
    let status = null;
    if (skillsLib.phase === 'loading') status = { key: 'skills.loading' };
    else if (skillsLib.phase === 'failed') status = { key: 'skills.failed' };
    showMessage(byId('skills-status'), status);
    byId('skills-retry').hidden = skillsLib.phase !== 'failed';
    byId('skills-new').hidden = !ready || !skillsLib.rights.write;
    byId('skills-who').hidden = !ready || skillsLib.rights.write;
    const all = [...groups.workspace, ...groups.waiting, ...groups.builtIn];
    const picked = all.some((skill) => skill.key === skillPick) ? skillPick : (all[0] || {}).key || null;
    skillsDrawn = drawnFrom();
    const row = (skill) => skillListRow(skill, skill.key === picked);
    redrawKeepingFocus(byId('skills-list'), [
      skillGroup('workspace', groups.workspace.map(row), ready ? t('skills.workspaceNone') : ''),
      skillGroup('waiting', groups.waiting.map(row)),
      skillGroup('builtIn', groups.builtIn.map(row)),
    ]);
    if (skillForm && skillForm.from === 'page') return;
    const skill = all.find((s) => s.key === picked);
    let detail = [];
    if (skill) detail = skillDetail(skill);
    else if (ready) detail = [el('p', { className: 'card__note', text: t('skills.pickOne') })];
    redrawKeepingFocus(byId('skills-detail'), detail);
  };

  const SKILL_ROWS = { description: 3, instructions: 10 };

  const skillReasonWords = (part, reason, value) => {
    const max = numberWords(Skills.LIMITS[part]);
    if (reason === 'required') return t(`skills.form.why.required.${part}`);
    if (reason === 'too_long' && Skills.overOf(part, value)) return t('skills.form.why.tooLongBy', { count: numberWords(String(value).length), max });
    if (reason === 'too_long') return t('skills.form.why.tooLong', { max });
    if (reason === 'secret_in_body') return t('skills.form.why.secret');
    return t('skills.form.why.invalid');
  };

  const paintSkillPart = (part) => {
    if (!skillForm) return;
    const id = `skill-form-${part}`;
    const field = byId(id);
    const reason = skillForm.errors[part];
    const over = Skills.overOf(part, field.value);
    const count = byId(`${id}-count`);
    count.textContent = over ? t('skills.form.over', { count: numberWords(over) }) : t('skills.form.left', { count: numberWords(Skills.leftOf(part, field.value)) });
    count.classList.toggle('field-count--over', over > 0);
    byId(`${id}-why`).textContent = reason ? skillReasonWords(part, reason, field.value) : '';
    byId(`${id}-why`).hidden = !reason;
    if (reason) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
    field.setAttribute('aria-describedby', [`${id}-hint`, reason ? `${id}-why` : null, `${id}-count`].filter(Boolean).join(' '));
  };

  const skillPartNode = (part, value) => {
    const id = `skill-form-${part}`;
    const attrs = { className: part === 'name' ? 'field' : 'field field--area', id, maxlength: String(Skills.LIMITS[part]), autocomplete: 'off', placeholder: t(`skills.form.${part}Placeholder`) };
    const field = part === 'name' ? el('input', { ...attrs, type: 'text' }) : el('textarea', { ...attrs, rows: String(SKILL_ROWS[part]) });
    field.value = value || '';
    field.addEventListener('input', () => {
      if (skillForm && Skills.overOf(part, field.value)) skillForm.errors[part] = 'too_long';
      else if (skillForm) delete skillForm.errors[part];
      paintSkillPart(part);
    });
    return el('div', { className: 'skill-form__part' }, [
      el('label', { className: 'field-label', for: id, text: t(`skills.form.${part}Label`) }),
      el('p', { className: 'skill-form__hint', id: `${id}-hint`, text: t(`skills.form.${part}Hint`) }),
      field,
      el('div', { className: 'skill-form__foot' }, [
        el('p', { className: 'field-why', id: `${id}-why`, hidden: true }),
        el('p', { className: 'field-count', id: `${id}-count` }),
      ]),
    ]);
  };

  const skillFormNode = (values) => {
    const cancel = el('button', { className: 'btn', type: 'button', id: 'skill-form-cancel', text: t('skills.form.cancel') });
    cancel.addEventListener('click', () => closeSkillForm());
    const form = el('form', { className: 'skill-form', id: 'skill-form', novalidate: true, 'aria-labelledby': 'skill-form-title' }, [
      el(skillForm.from === 'edit' ? 'h1' : 'h2', { className: 'page__title', id: 'skill-form-title', tabindex: '-1', text: skillForm.key ? t('skills.form.changeTitle', { skill: skillForm.name }) : t('skills.form.newTitle') }),
      el('p', { className: 'page__sub', text: t('skills.form.body') }),
      el('div', { id: 'skill-form-claude' }, [claudeBoxNode()]),
      el('div', { className: 'panel skill-form__fields' }, Skills.PARTS.map((part) => skillPartNode(part, values[part]))),
      el('p', { className: 'message', id: 'skill-form-message', role: 'status', hidden: true }),
      el('div', { className: 'actions actions--save' }, [el('button', { className: 'btn btn--primary', type: 'submit', id: 'skill-form-save', text: t('skills.form.save') }), cancel]),
    ]);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      saveSkillForm();
    });
    return form;
  };

  const CLAUDE_REASONS = Object.freeze(['header_open', 'empty', 'too_big', 'not_text', 'unreadable']);

  const codeNode = (text) => el('code', { className: 'cc-code', text });

  const listNode = (items) => {
    const words = items.map((item) => (typeof item === 'string' ? item : item.code));
    let at = 0;
    return el('span', {}, new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).formatToParts(words).map((part) => {
      if (part.type !== 'element') return document.createTextNode(part.value);
      const item = items[at];
      at += 1;
      return typeof item === 'string' ? document.createTextNode(item) : codeNode(item.code);
    }));
  };

  const richNode = (key, params = {}) => el('span', {}, t(key).split(/(\{\w+\})/).filter(Boolean).map((piece) => {
    const name = /^\{(\w+)\}$/.exec(piece);
    const value = name ? params[name[1]] : undefined;
    if (value === undefined || value === null) return document.createTextNode(piece);
    return typeof value === 'object' ? value : document.createTextNode(String(value));
  }));

  const oneOrMany = (count) => (count === 1 ? 'One' : 'Many');

  const textList = (value) => (Array.isArray(value) ? value.map(String) : []);

  const codeWords = (words, more = 0) => listNode([...words.map((word) => ({ code: word })), ...(more > 0 ? [t('skills.claude.note.more', { count: numberWords(more) })] : [])]);

  const CLAUDE_NOTES = {
    same_name: (note) => richNode(note.mayChange ? 'skills.claude.note.sameName' : 'skills.claude.note.sameNameOnly', { skill: note.skill }),
    no_header: (note) => richNode(note.name === 'file' ? 'skills.claude.note.noHeaderFile' : 'skills.claude.note.noHeaderFolder'),
    no_description: () => richNode('skills.claude.note.noDescription'),
    settings: (note) => richNode(`skills.claude.note.settings${oneOrMany(note.keys.length)}`, { keys: codeWords(note.keys) }),
    files: (note) => richNode(`skills.claude.note.files${oneOrMany(note.count)}`, { count: numberWords(note.count), names: codeWords(note.names, note.count - note.names.length) }),
    fill_ins: (note) => richNode(`skills.claude.note.fillIns${oneOrMany(note.words.length + note.more)}`, { words: codeWords(note.words, note.more) }),
    commands: (note) => richNode(`skills.claude.note.commands${oneOrMany(note.words.length + note.more)}`, { words: codeWords(note.words, note.more) }),
    manual: () => richNode('skills.claude.note.manual'),
  };

  const claudeNoteOf = (note) => {
    if (!note || !Object.prototype.hasOwnProperty.call(CLAUDE_NOTES, note.code) || note.code === 'same_name') return null;
    const count = (value) => (Number.isInteger(value) && value > 0 ? value : 0);
    return { code: note.code, name: note.name, keys: textList(note.keys), names: textList(note.names), words: textList(note.words), more: count(note.more), count: count(note.count) };
  };

  const plainName = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

  const formLibrary = () => (skillForm && skillForm.from === 'edit' ? (editing && editing.library) || [] : skillsLib.skills);

  const inLibrary = (name, except = null) => formLibrary().find((skill) => skill && !skill.retiredAt && skill.key !== except && plainName(skill.name || skill.key) === plainName(name)) || null;

  const skillHost = () => byId(skillForm && skillForm.from === 'edit' ? 'agent-skill-form' : 'skills-detail');

  const claudeBoxNode = () => {
    const { brought } = skillForm;
    if (!brought) {
      return el('div', { className: 'cc-box' }, [
        el('span', { className: 'cc-box__icon', 'aria-hidden': 'true' }, [Icons.icon('file-import')]),
        el('div', { className: 'cc-box__text' }, [el('strong', { text: t('skills.claude.boxTitle') }), el('span', { text: t('skills.claude.boxText') })]),
        iconButton({ id: 'skill-form-claude-choose', text: t('skills.claude.choose') }, () => openClaudeChooser()),
      ]);
    }
    const same = inLibrary(brought.name, skillForm.key);
    const notes = [same ? { code: 'same_name', skill: same.name || same.key, mayChange: Skills.mayChange(same) } : null, ...brought.notes]
      .filter(Boolean).map((note) => CLAUDE_NOTES[note.code](note));
    return el('div', { className: 'cc-note', role: 'status' }, [
      el('div', { className: 'cc-note__head' }, [
        el('span', { className: 'cc-note__icon', 'aria-hidden': 'true' }, [Icons.icon('file-import')]),
        el('div', { className: 'cc-note__text' }, [
          el('p', { className: 'cc-note__title', id: 'skill-form-claude-file' }, [richNode('skills.claude.from', { file: el('span', { className: 'cc-path', text: brought.file }) })]),
          el('p', { className: 'cc-note__sub', text: t(brought.undo ? 'skills.claude.replaced' : 'skills.claude.check') }),
        ]),
        el('div', { className: 'cc-note__actions' }, [
          brought.undo ? iconButton({ id: 'skill-form-claude-undo', icon: 'arrow-back-up', text: t('skills.claude.undo') }, () => undoBringIn()) : null,
          iconButton({ id: 'skill-form-claude-again', text: t('skills.claude.chooseAnother') }, () => openClaudeChooser()),
        ]),
      ]),
      notes.length ? el('ul', { className: 'cc-note__list', id: 'skill-form-claude-notes' }, notes.map((node) => el('li', {}, [node]))) : null,
    ]);
  };

  const paintClaudeBox = () => {
    if (skillForm) byId('skill-form-claude').replaceChildren(claudeBoxNode());
  };

  const fillSkillForm = (values) => {
    skillForm.errors = {};
    Skills.PARTS.forEach((part) => {
      const field = byId(`skill-form-${part}`);
      field.value = values[part] || '';
      field.scrollTop = 0;
      if (Skills.overOf(part, field.value)) skillForm.errors[part] = 'too_long';
      paintSkillPart(part);
    });
    say(byId('skill-form-message'), null);
  };

  const claudeErrorNode = (error) => el('p', { className: 'cc-error', id: 'skill-chooser-error', role: 'alert' }, [
    Icons.icon('alert-triangle'),
    richNode('skills.claude.cantUse', { file: error.file, why: richNode(`skills.claude.why.${error.reason}`, { line: codeNode('---') }) }),
  ]);

  const claudeRow = (skill) => {
    const button = el('button', { className: 'app-row skill-pick cc-row', type: 'button', 'data-focus': `cc-${skill.key}` }, [
      skillMark(),
      el('span', { className: 'app-row__text' }, [
        el('span', { className: 'app-row__name', text: skill.name }),
        el('span', { className: 'cc-row__folder', text: skill.key }),
        skill.description ? el('span', { className: 'skill-pick__about', text: skill.description }) : null,
      ]),
      inLibrary(skill.name) ? el('span', { className: 'pill pill--have', text: t('skills.claude.inLibrary') }) : null,
      Icons.icon('chevron-right'),
    ]);
    button.addEventListener('click', () => readClaudeFile(() => window.agents.readClaudeSkill(skill.key)));
    return el('li', {}, [button]);
  };

  const claudeChooserParts = (chooser) => {
    const heading = el(skillForm.from === 'edit' ? 'h1' : 'h2', { className: 'page__title', id: 'skill-chooser-title', tabindex: '-1', 'data-focus': 'cc-title', text: t('skills.claude.title') });
    const where = chooser.folder ? el('p', { className: 'page__sub cc-where' }, [richNode('skills.claude.where', { folder: el('span', { className: 'cc-path', text: chooser.folder }) })]) : null;
    if (chooser.phase === 'loading') return [heading, where, el('p', { className: 'card__note', role: 'status', text: t('skills.claude.looking') })];
    const left = (keys, one, many) => (keys.length ? el('p', { className: 'card__note' }, [richNode(keys.length === 1 ? one : many, { folders: codeWords(keys) })]) : null);
    const rows = chooser.skills.map(claudeRow);
    return [
      heading,
      where,
      rows.length ? el('ul', { className: 'app-rows cc-list', id: 'skill-chooser-list' }, rows) : el('div', { className: 'panel cc-empty', id: 'skill-chooser-empty' }, [
        el('span', { className: 'app-logo app-logo--large skill-mark', 'aria-hidden': 'true' }, [Icons.icon('folder')]),
        el('p', { className: 'cc-empty__title', text: t('skills.claude.emptyTitle') }),
        el('p', { className: 'cc-empty__text', text: t('skills.claude.emptyText') }),
      ]),
      left(chooser.leftOut, 'skills.claude.leftOutOne', 'skills.claude.leftOutMany'),
      left(chooser.cantUse, 'skills.claude.cantUseOne', 'skills.claude.cantUseMany'),
      el('div', { className: 'cc-foot' }, [
        iconButton({ id: 'skill-chooser-pick', icon: 'folder', text: t('skills.claude.pickOther'), focus: 'cc-pick' }, () => readClaudeFile(() => window.agents.pickClaudeSkill())),
        iconButton({ id: 'skill-chooser-back', className: 'btn btn--small btn--ghost', icon: 'arrow-left', text: t('skills.claude.back'), focus: 'cc-back' }, () => closeClaudeChooser()),
      ]),
      chooser.error ? claudeErrorNode(chooser.error) : null,
      rows.length ? el('p', { className: 'card__note', text: t('skills.claude.elsewhere') }) : null,
    ];
  };

  const paintClaudeChooser = ({ focus = false } = {}) => {
    const form = skillForm;
    if (!form) return;
    if (!form.chooser) {
      if (form.chooserNode) form.chooserNode.remove();
      form.chooserNode = null;
      return;
    }
    if (!form.chooserNode) {
      form.chooserNode = el('div', { className: 'cc-chooser', id: 'skill-chooser' });
      skillHost().appendChild(form.chooserNode);
    }
    redrawKeepingFocus(form.chooserNode, claudeChooserParts(form.chooser));
    if (focus) byId('skill-chooser-title').focus();
  };

  const openClaudeChooser = async () => {
    const form = skillForm;
    if (!form || form.saving || form.chooser) return;
    form.chooser = { phase: 'loading', folder: '', skills: [], leftOut: [], cantUse: [], error: null, busy: false };
    byId('skill-form').hidden = true;
    paintClaudeChooser({ focus: true });
    skillHost().scrollTop = 0;
    const answer = await window.agents.claudeSkills();
    if (skillForm !== form || !form.chooser) return;
    const ok = Boolean(answer) && answer.outcome === 'ok';
    const skills = ok && Array.isArray(answer.skills) ? answer.skills.filter((skill) => skill && typeof skill.key === 'string') : [];
    form.chooser = {
      ...form.chooser,
      phase: 'ok',
      folder: ok ? String(answer.folder || '') : '',
      skills: skills.map((skill) => ({ key: skill.key, name: String(skill.name || skill.key), description: String(skill.description || '') })),
      leftOut: ok ? textList(answer.leftOut) : [],
      cantUse: ok ? textList(answer.cantUse) : [],
    };
    paintClaudeChooser();
  };

  const closeClaudeChooser = () => {
    const form = skillForm;
    if (!form || !form.chooser) return;
    form.chooser = null;
    paintClaudeChooser();
    byId('skill-form').hidden = false;
    byId(form.brought ? 'skill-form-claude-again' : 'skill-form-claude-choose').focus();
  };

  const bringIn = (form, skill) => {
    const was = skillValues();
    const next = { name: String(skill.name || ''), description: String(skill.description || ''), instructions: String(skill.instructions || '') };
    const before = Skills.partsOf(was);
    const after = Skills.partsOf(next);
    const replaced = Skills.PARTS.some((part) => before[part] && before[part] !== after[part]);
    form.brought = {
      name: next.name,
      file: String(skill.file || ''),
      notes: (Array.isArray(skill.notes) ? skill.notes : []).map(claudeNoteOf).filter(Boolean),
      undo: replaced ? { values: was, brought: form.brought } : null,
    };
    form.chooser = null;
    paintClaudeChooser();
    fillSkillForm(next);
    byId('skill-form').hidden = false;
    paintClaudeBox();
    skillHost().scrollTop = 0;
    byId('skill-form-title').focus();
  };

  /* Reading waits on the disk or on Windows' picker; the form may have closed, or another file been chosen, by the time it answers. */
  const readClaudeFile = async (read) => {
    const form = skillForm;
    if (!form || !form.chooser || form.chooser.busy) return;
    form.chooser.busy = true;
    const answer = await read();
    if (skillForm !== form || !form.chooser) return;
    form.chooser.busy = false;
    if (answer && answer.outcome === 'ok' && answer.skill) {
      bringIn(form, answer.skill);
      return;
    }
    form.chooser.error = answer && answer.outcome === 'cancelled' ? null : {
      file: String((answer && answer.file) || ''),
      reason: CLAUDE_REASONS.includes(answer && answer.reason) ? answer.reason : 'unreadable',
    };
    paintClaudeChooser();
    /* The reason sits under the list, which can run past the bottom of the window. */
    if (form.chooser.error) byId('skill-chooser-error').scrollIntoView({ block: 'nearest' });
  };

  const undoBringIn = () => {
    const form = skillForm;
    if (!form || !form.brought || !form.brought.undo) return;
    const { values, brought } = form.brought.undo;
    form.brought = brought;
    fillSkillForm(values);
    paintClaudeBox();
    byId(form.brought ? 'skill-form-claude-again' : 'skill-form-claude-choose').focus();
  };

  const skillDrafts = new Map();

  const skillValues = () => Object.fromEntries(Skills.PARTS.map((part) => [part, byId(`skill-form-${part}`).value]));

  /* Both pages use the same form, so only one is open at a time; the other's words wait in `skillDrafts`. */
  const openSkillForm = ({ from, skill = null }) => {
    if (skillForm && skillForm.saving) return;
    closeSkillForm({ focus: false, keep: true });
    const before = skill ? Skills.partsOf(skill) : null;
    const place = `${from}:${from === 'edit' ? editing.agentId : (skill || {}).key || ''}`;
    const kept = skillDrafts.get(place) || { values: before || {}, brought: null };
    skillAsking = null;
    skillNote = null;
    byId('skills-message').hidden = true;
    skillForm = {
      from, place, key: skill ? skill.key : null, name: skill ? skill.name || skill.key : '', before, wasLive: Boolean(skill) && !Skills.WAITING.includes(Skills.stateOf(skill)), errors: {}, saving: false,
      brought: kept.brought, chooser: null, chooserNode: null,
    };
    const host = from === 'edit' ? byId('agent-skill-form') : byId('skills-detail');
    host.replaceChildren(skillFormNode(kept.values));
    host.scrollTop = 0;
    Skills.PARTS.forEach(paintSkillPart);
    if (from === 'edit') {
      byId('agent-edit-form').hidden = true;
      host.hidden = false;
    } else if (window.getComputedStyle(host).getPropertyValue('position') !== 'sticky') host.scrollIntoView({ block: 'start' });
    byId('skill-form-title').focus();
  };

  const closeSkillForm = ({ focus = true, keep = false } = {}) => {
    const form = skillForm;
    if (!form) return;
    const values = skillValues();
    if (keep && !Skills.sameParts(form.before, values)) skillDrafts.set(form.place, { values, brought: form.brought });
    else skillDrafts.delete(form.place);
    skillForm = null;
    if (form.from === 'edit') {
      byId('agent-skill-form').replaceChildren();
      byId('agent-skill-form').hidden = true;
      if (!editing) return;
      byId('agent-edit-form').hidden = false;
      if (focus) byId('agent-edit-new-skill').focus();
      return;
    }
    byId('skills-detail').replaceChildren();
    renderSkills();
    byId('skills-detail').scrollTop = 0;
    if (focus) byId(form.key ? 'skill-change' : 'skills-new').focus();
  };

  const savedWords = (form, saved) => {
    if (!form.key) return saved.waits ? 'skills.savedWaits' : 'skills.savedOn';
    if (!saved.waits) return 'skills.savedChange';
    return form.wasLive ? 'skills.savedChangeWaits' : 'skills.savedWaits';
  };

  /* Started from Edit, the new skill comes back switched on for the agent, ready to save with it; one that waits for approval stays off. */
  const newSkillInEdit = async (saved, values) => {
    const { key, name } = saved.skill;
    const id = editing && editing.agentId;
    closeSkillForm({ focus: false });
    if (!editing || editing.agentId !== id) return;
    const answer = await window.agents.listSkills();
    if (!editing || editing.agentId !== id) return;
    if (answer && answer.outcome === 'ok') {
      editing.library = libraryOf(answer);
      editing.rights = rightsOf(answer);
    }
    if (!editing.library.some((skill) => skill.key === key)) {
      editing.library = [...editing.library, { key, name, description: values.description, source: 'data', form: 'words', enabled: !saved.waits, approval: saved.waits ? { state: 'pending' } : null }];
    }
    let words = 'skills.savedWaits';
    if (!saved.waits) words = editing.namedKeys.size + newlyOn().length >= SKILLS_MAX ? 'agent.newSkillFull' : 'agent.newSkillOn';
    if (words === 'agent.newSkillOn') editing.on.add(key);
    renderEditSkills(words === 'agent.newSkillOn' ? key : null);
    if (words !== 'agent.newSkillOn') byId('agent-edit-new-skill').focus();
    say(byId('agent-edit-message'), words, { skill: name, agent: (editedAgent() || {}).name || '' });
  };

  const saveSkillForm = async () => {
    const form = skillForm;
    if (!form || form.saving) return undefined;
    const message = byId('skill-form-message');
    const values = skillValues();
    form.errors = Skills.formErrors(values);
    Skills.PARTS.forEach(paintSkillPart);
    const missing = Skills.PARTS.find((part) => form.errors[part]);
    if (missing) {
      say(message, null);
      byId(`skill-form-${missing}`).focus();
      return undefined;
    }
    const body = Skills.partsOf(values);
    if (form.before && Skills.sameParts(form.before, body)) return say(message, 'skills.form.nothingChanged');
    form.saving = true;
    byId('skill-form-save').disabled = true;
    say(message, 'skills.form.saving');
    const saved = form.key ? await window.agents.updateSkill(form.key, body) : await window.agents.createSkill(body);
    if (saved && saved.outcome === 'ok') skillDrafts.delete(form.place);
    if (skillForm !== form) return undefined;
    if (saved && saved.outcome === 'ok' && saved.skill) {
      if (form.from === 'edit') return newSkillInEdit(saved, body);
      skillPick = saved.skill.key;
      await loadSkills();
      if (skillForm !== form) return undefined;
      closeSkillForm({ focus: false });
      skillNote = { key: savedWords(form, saved), params: { skill: saved.skill.name } };
      renderSkills();
      if (view === 'skills') byId('skill-title').focus();
      return undefined;
    }
    form.saving = false;
    byId('skill-form-save').disabled = false;
    const reasons = Skills.reasonsOf(saved && saved.errors);
    form.errors = Object.fromEntries(Skills.PARTS.filter((part) => reasons[part]).map((part) => [part, reasons[part]]));
    Skills.PARTS.forEach(paintSkillPart);
    const refused = Skills.PARTS.find((part) => form.errors[part]);
    if (refused) {
      say(message, 'skills.form.fix');
      byId(`skill-form-${refused}`).focus();
      return undefined;
    }
    if (saved && saved.status === 403) return say(message, form.key ? 'skills.form.refusedChange' : 'skills.form.refused');
    if (saved && saved.outcome === 'gone') return say(message, 'skills.form.gone');
    return say(message, reasons.other ? 'skills.form.invalid' : 'skills.form.failed');
  };

  const setupView = (state) => {
    if (!state.setupDone && ['asleep', 'awake'].includes(state.setupStep)) return 'welcome';
    if (WaitView.reasonOf(state) === 'signed_out' && !wantsSignIn) return 'wait';
    if (state.phase !== 'connected') return 'connect';
    wantsSignIn = false;
    if (!state.setupDone) return view === 'meet' ? 'meet' : 'connect';
    return null;
  };

  const PAGES = {
    agents: 'page-agents', agent: 'page-agent', settings: 'page-settings', team: 'page-team', newTeam: 'page-newTeam', closeUp: 'page-closeUp', needs: 'page-needs', apps: 'page-apps', skills: 'page-skills',
    result: 'page-result', today: 'page-today', wakeUps: 'page-wakeUps',
  };

  const show = (next) => {
    if (next !== 'team' && live && live.replay) stopReplay();
    const before = view;
    view = next;
    if (before !== next) cards.clear();
    byId('view-welcome').hidden = next !== 'welcome';
    byId('view-connect').hidden = next !== 'connect';
    byId('view-wait').hidden = next !== 'wait';
    byId('view-meet').hidden = next !== 'meet';
    byId('view-shell').hidden = !PAGES[next];
    Object.entries(PAGES).forEach(([name, id]) => { byId(id).hidden = name !== next; });
    document.querySelectorAll('[data-go]').forEach((node) => {
      const here = node.dataset.go === next || (node.dataset.go === 'agents' && ['agent', 'team', 'closeUp'].includes(next)) || (node.dataset.go === 'today' && next === 'result');
      if (here) node.setAttribute('aria-current', 'page');
      else node.removeAttribute('aria-current');
    });
    if (next === 'settings') {
      renderCopies();
      if (before !== 'settings') loadRules();
    }
    if (next === 'needs') needsNote = null;
    if (current) render(current);
    if (next === 'apps') loadApps();
    if (next === 'skills' && before !== 'skills') {
      byId('skills-message').hidden = true;
      loadSkills();
    }
    if (next === 'newTeam') loadReadyMade();
    if (next === 'today') pages.loadToday();
    if (next === 'connect' && before !== 'connect' && current) setup.focusNext(current);
  };

  const go = (next) => {
    show(next);
    const heading = {
      agents: 'agents-title', settings: 'settings-title', meet: 'meet-title', team: 'team-title', newTeam: 'new-title', wait: 'view-wait-title', closeUp: 'closeup-title', needs: 'needs-title', apps: 'apps-title', skills: 'skills-title',
      welcome: 'welcome-title', result: 'result-title', today: 'today-title', wakeUps: 'wake-title',
    }[next];
    if (heading) byId(heading).focus();
  };

  let keptFor = null;

  const forgetDrafts = () => {
    [questionUi, editDrafts, aboutDrafts, tellDrafts, choicesNotSaved, skillDrafts].forEach((kept) => kept.clear());
    ['give-text', 'talk-text', 'closeup-tell'].forEach((id) => { byId(id).value = ''; });
    if (editing) closeEdit();
    aboutEditing = false;
    closeSkillForm({ focus: false });
    dropDraft();
    pages.forgetDrafts();
    rulesKept = null;
    byId('rules-body').hidden = true;
  };

  /* Words kept for one workspace never show up, and are never saved, in another. */
  const followWorkspace = ({ phase, workspace, workspaceName }) => {
    if (phase !== 'connected') return;
    const now = JSON.stringify([workspace, workspaceName]);
    if (keptFor && keptFor !== now) forgetDrafts();
    keptFor = now;
  };

  const render = (state) => {
    const previousPhase = current && current.phase;
    const previousStep = current && current.setupStep;
    const heldBefore = current && WaitView.heldWords(current.jobs && current.jobs.trouble);
    current = state;
    followWorkspace(state);
    if (heldBefore && heldBefore !== WaitView.heldWords(state.jobs && state.jobs.trouble) && byId('give-message').textContent === t(heldBefore)) say(byId('give-message'));
    dropGivenNote(state.jobs || {});
    document.body.classList.toggle('motion-off', state.motion === false);
    const forced = setupView(state);
    if (forced && forced !== view) return show(forced);
    if (!forced && (!view || view === 'connect' || view === 'meet' || view === 'wait' || view === 'welcome')) return show('agents');
    if (forced === 'welcome' && previousStep && previousStep !== state.setupStep) byId('welcome-title').focus();
    if (view === 'welcome') setup.renderWelcome(state);
    if (view === 'wait') renderWait(byId('view-wait'), 'view-wait');

    document.querySelectorAll('[data-when]').forEach((node) => { node.hidden = node.dataset.when !== state.phase; });
    const workspace = state.workspaceName || hostOf(state.workspace);
    byId('connected-to').textContent = t('connect.alianhub.connectedTo', { workspace });
    showMessage(byId('connect-error'), state.error);
    showMessage(byId('connect-notice'), state.notice);
    if (state.workspace && !byId('workspace').value) byId('workspace').value = state.workspace;
    renderClaude(state.claude);
    renderFolder(state.folder);
    setup.renderConnect(state);

    if (view === 'meet') {
      renderMeet();
      setup.renderTryOut(state);
    }
    if (view === 'wakeUps') pages.renderWakeUps(state);
    if (view === 'agents') renderAgentsPage();
    if (view === 'agent') renderAgentHero();
    if (view === 'team' || view === 'closeUp') renderTeamPage();
    else if (state.jobs && state.jobs.team) syncLive();
    if (view === 'team') {
      applyAsking();
      renderTalk();
    }
    if (view === 'closeUp') renderCloseUp();
    if (view === 'needs') renderNeeds();
    if (view === 'skills' && drawnFrom() !== skillsDrawn) renderSkills();
    renderBadge(state);
    renderSettings(state);
    setup.renderPrefs(state);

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
    ['cancel', 'registering-cancel'].forEach((id) => on(id, () => window.agents.cancelSignIn()));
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
    on('settings-claude-action', () => {
      const row = CLAUDE_ROW[current.claude && current.claude.phase];
      if (!row) return;
      if (row.ask) {
        claudeAsking = row.ask;
        renderClaudeRow(current.claude);
        byId('claude-ask-no').focus();
        return;
      }
      if (row.run) row.run();
    });
    on('claude-ask-no', () => {
      claudeAsking = null;
      renderClaudeRow(current.claude);
      byId('settings-claude-action').focus();
    });
    on('claude-ask-yes', () => {
      const ask = CLAUDE_ASKS[claudeAsking];
      claudeAsking = null;
      renderClaudeRow(current.claude);
      if (ask) ask.run();
    });
    on('way-console', () => window.agents.claudeSignIn('console'));
    on('way-sso', () => window.agents.claudeSignIn('sso'));
    on('claude-recheck', () => window.agents.claudeCheck());
    on('connect-folder-choose', () => chooseFolder(['connect-folder-error']));
    on('settings-folder-change', () => chooseFolder(['settings-folder-error']));
    ['wait-button', 'view-wait-button'].forEach((id) => on(id, (event) => waitAction(event.currentTarget.dataset.action)));
    on('last-end-close', () => window.agents.forgetEnd());
    on('last-end-see', () => {
      const lastEnd = current && current.jobs && current.jobs.lastEnd;
      if (lastEnd && lastEnd.runId) pages.openResult(lastEnd.runId);
    });
    byId('give-form').addEventListener('submit', (event) => {
      event.preventDefault();
      giveJob();
    });
    on('team-back', () => {
      viewTeamId = null;
      go('agents');
    });
    on('team-from-start', () => replay());
    byId('talk-form').addEventListener('submit', (event) => {
      event.preventDefault();
      sendTalk();
    });
    on('talk-everyone', () => sendQuick(byId('talk-everyone'), 'everyone'));
    on('talk-shorter', () => sendQuick(byId('talk-shorter'), 'shorter'));
    on('closeup-back', () => go('team'));
    byId('closeup-form').addEventListener('submit', (event) => {
      event.preventDefault();
      tellCloseUp();
    });
    on('closeup-stop', () => {
      askingStopAgent = true;
      renderCloseUp();
      byId('closeup-stop-no').focus();
    });
    on('closeup-stop-no', () => {
      askingStopAgent = false;
      renderCloseUp();
      if (!byId('closeup-stop').hidden) byId('closeup-stop').focus();
    });
    on('closeup-stop-yes', () => stopCloseUp());
    on('needs-retry', () => window.agents.refreshQuestions());
    on('needs-alianhub', async () => {
      const opened = await window.agents.openInAlianHub('inbox');
      needsNote = opened && opened.ok ? null : { key: 'needs.openFailed' };
      if (view === 'needs') renderNeeds();
    });
    on('apps-retry', () => loadApps());
    on('skills-retry', () => loadSkills());
    on('skills-new', () => openSkillForm({ from: 'page' }));
    on('agent-edit-new-skill', () => {
      if (editing && editing.rights.write) openSkillForm({ from: 'edit' });
    });
    byId('apps-find').addEventListener('input', (event) => {
      appWords = String(event.target.value || '').slice(0, 80);
      renderApps();
    });
    on('team-to-now', () => {
      stopReplay();
      renderTeamPage();
      byId('team-from-start').focus();
    });
    on('team-pause', async () => {
      await window.agents.pause();
      byId('team-carry-on').focus();
    });
    on('team-carry-on', async () => {
      await window.agents.carryOn();
      byId('team-pause').focus();
    });
    byId('new-form').addEventListener('submit', (event) => {
      event.preventDefault();
      buildDraft();
    });
    byId('new-draft').addEventListener('submit', (event) => {
      event.preventDefault();
      saveDraft();
    });
    byId('new-ready-kind').addEventListener('change', (event) => {
      readyKind = event.target.value;
      renderReady();
    });
    on('new-ready-retry', () => loadReadyMade());
    on('new-add-role-button', () => {
      const found = ready && ReadyTeams.findRole(ready, byId('new-add-role').value);
      if (found) addReady(found.role);
    });
    on('agent-edit', () => openEdit());
    on('agent-alianhub', async () => {
      const opened = agentId ? await window.agents.openInAlianHub('agent', agentId) : null;
      say(byId('agent-message'), opened && opened.ok ? null : 'agent.openFailed');
    });
    on('agent-edit-cancel', () => closeEdit());
    byId('rules-words').addEventListener('input', renderRulesForm);
    byId('rules-limits').addEventListener('change', renderRulesForm);
    on('rules-save', () => saveRules());
    on('rules-retry', () => loadRules());
    byId('agent-edit-form').addEventListener('submit', (event) => {
      event.preventDefault();
      saveEdit();
    });
    byId('agent-edit-description').addEventListener('input', renderDescriptionCount);
    on('team-about-edit', () => openAbout());
    on('team-about-cancel', () => closeAbout());
    byId('team-about-form').addEventListener('submit', (event) => {
      event.preventDefault();
      saveAbout();
    });
    byId('at-once').addEventListener('change', (event) => window.agents.setHelpersAtOnce(Number(event.target.value)));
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
    on('choices-ask-all', () => sendChoices('choices-ask-all', (id) => window.agents.askAboutEverything(id)));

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
      forgetDrafts();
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
  };

  const pages = Pages.create({ t, el, byId, avatarNode, Icons, go: (next) => go(next), replay: (journal) => replay(journal) });
  const setup = Setup.create({ t, el, byId, avatarNode, Icons, TeamView, lookup, current: () => current });

  const start = async () => {
    strings = await window.agents.strings();
    fillStaticText();
    buildRuleLimits();
    Icons.fill();
    renderExamples();
    wire();
    pages.wire();
    setup.wire();
    window.agents.onGo((page) => {
      if (!PAGES[page] || !current || current.phase !== 'connected' || !current.setupDone) return;
      if (page === 'team' && jobTeam()) viewTeamId = null;
      go(page);
    });
    window.agents.onMasterRulesChanged(() => {
      if (view === 'settings') loadRules();
    });
    window.agents.onSkillsChanged(() => {
      if (view === 'skills' && !(skillForm && skillForm.saving)) loadSkills();
      if (editing && editing.phase === 'ok') refreshEditSkills();
    });
    window.agents.onTryOut((snapshot) => {
      if (current) current = { ...current, tryOut: snapshot };
      if (view === 'meet' && current) setup.renderTryOut(current);
    });
    window.agents.onStep(({ runId, step }) => {
      if (view === 'closeUp' && step && (step.agent === closeKey || step.helper === closeKey || (closeKey === 'lead' && !step.agent))) queueCloseUp();
      if (live && live.replay) return undefined;
      if (live && live.runId === runId) return queueStep(step);
      const team = jobTeam();
      if (team && team.runId === runId) {
        live = null;
        syncLive();
      }
      return undefined;
    });
    window.agents.onTalk((snapshot) => {
      if (!snapshot) return;
      applyTalk(snapshot);
      if (view === 'team') renderTalk();
    });
    applyTalk(await window.agents.talkState());
    setInterval(() => { if (view === 'team' || view === 'closeUp') renderTeamPage(); }, 5000);
    window.agents.onState(render);
    render(await window.agents.state());
  };

  start();
})();
