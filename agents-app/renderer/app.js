(() => {
  let strings = {};
  let current = null;

  const lookup = (key) => String(key || '').split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), strings);

  const t = (key, params = {}) => {
    const text = lookup(key);
    if (typeof text !== 'string') return '';
    return text.replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined ? match : String(params[name])));
  };

  const byId = (id) => document.getElementById(id);

  const fillStaticText = () => {
    document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => { node.setAttribute('placeholder', t(node.dataset.i18nPlaceholder)); });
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

  let askingInstall = false;
  let renaming = false;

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
  };

  const timeOf = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const jobsText = (state) => {
    if (state.phase !== 'connected') return t('jobs.signedOut');
    const jobs = state.jobs || {};
    if (jobs.phase === 'working') return t('jobs.working');
    if (jobs.phase === 'notReady') return t('jobs.notReady');
    if (jobs.phase === 'resting' && jobs.restReason === 'signed_out') return t('jobs.restingSignedOut');
    if (jobs.phase === 'resting') return jobs.restingUntil ? t('jobs.resting', { time: timeOf(jobs.restingUntil) }) : t('jobs.restingNoTime');
    return t('jobs.idle');
  };

  const renderRename = (state) => {
    const canRename = state.phase === 'connected';
    if (!canRename) renaming = false;
    byId('rename').hidden = renaming || !canRename;
    byId('name-show').hidden = renaming;
    byId('rename-form').hidden = !renaming;
    showMessage(byId('rename-error'), renaming ? state.renameError : null);
  };

  const render = (state) => {
    const previousPhase = current && current.phase;
    current = state;
    document.querySelectorAll('[data-when]').forEach((node) => { node.hidden = node.dataset.when !== state.phase; });

    const workspace = state.workspaceName || hostOf(state.workspace);
    byId('connected-to').textContent = t('connect.alianhub.connectedTo', { workspace });
    showMessage(byId('connect-error'), state.error);
    showMessage(byId('connect-notice'), state.notice);
    if (state.workspace && !byId('workspace').value) byId('workspace').value = state.workspace;

    const sww = byId('start-with-windows');
    sww.setAttribute('aria-checked', String(Boolean(state.startWithWindows)));
    byId('sww-body').textContent = t(state.startWithWindowsApplies ? 'computer.startWithWindowsBody' : 'computer.startWithWindowsDev');

    byId('computer-name').textContent = state.computerName || '';
    renderRename(state);
    renderClaude(state.claude);
    byId('jobs-status').textContent = jobsText(state);
    const signedIn = state.phase === 'connected';
    byId('account').textContent = signedIn ? t('computer.signedInTo', { workspace }) : t('computer.notSignedIn');
    byId('sign-out').hidden = !signedIn;
    byId('version').textContent = t('computer.version', { version: state.version });
    const signingKey = { signed: 'computer.signedBuild', unsigned: 'computer.unsignedBuild', development: 'computer.developmentBuild' }[state.signing];
    byId('signing').textContent = signingKey ? t(signingKey) : '';

    if (previousPhase && previousPhase !== state.phase) {
      if (state.phase === 'signedOut') byId('workspace').focus();
      if (state.phase === 'waiting') byId('reopen').focus();
    }
  };

  const wire = () => {
    byId('connect-form').addEventListener('submit', (event) => {
      event.preventDefault();
      window.agents.connect(byId('workspace').value);
    });
    byId('reopen').addEventListener('click', () => window.agents.reopenSignIn());
    byId('cancel').addEventListener('click', () => window.agents.cancelSignIn());
    byId('sign-out').addEventListener('click', () => window.agents.signOut());
    byId('claude-install').addEventListener('click', () => {
      askingInstall = true;
      renderClaude(current.claude);
      byId('install-yes').focus();
    });
    byId('install-yes').addEventListener('click', () => {
      askingInstall = false;
      window.agents.claudeInstall(true);
    });
    byId('install-no').addEventListener('click', () => {
      askingInstall = false;
      renderClaude(current.claude);
      byId('claude-install').focus();
    });
    byId('claude-sign-in').addEventListener('click', () => window.agents.claudeSignIn('claude'));
    byId('way-console').addEventListener('click', () => window.agents.claudeSignIn('console'));
    byId('way-sso').addEventListener('click', () => window.agents.claudeSignIn('sso'));
    byId('claude-recheck').addEventListener('click', () => window.agents.claudeCheck());
    byId('rename').addEventListener('click', () => {
      renaming = true;
      byId('rename-field').value = (current && current.computerName) || '';
      renderRename(current);
      byId('rename-field').focus();
    });
    byId('rename-cancel').addEventListener('click', () => {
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
    byId('start-with-windows').addEventListener('click', () => {
      window.agents.setStartWithWindows(!(current && current.startWithWindows));
    });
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
