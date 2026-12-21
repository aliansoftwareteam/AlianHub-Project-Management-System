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
