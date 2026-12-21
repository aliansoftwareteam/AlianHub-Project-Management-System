const SCHEME = 'alianhub-agents';

const isAgentsLink = (arg) => typeof arg === 'string' && arg.toLowerCase().startsWith(`${SCHEME}://`);

const findAgentsLink = (argv) => (Array.isArray(argv) ? argv.find(isAgentsLink) : undefined) || null;

const hostOf = (link) => {
  const match = String(link || '').match(/^[a-z-]+:\/\/([^/?#]*)/i);
  return match ? match[1].toLowerCase() : '';
};

const paramsOf = (link) => new URLSearchParams(String(link || '').split('?').slice(1).join('?'));

const deepLinkKind = (link) => (isAgentsLink(link) && hostOf(link) === 'authorize' ? 'authorize' : null);

const authorizeParams = (link) => {
  const params = paramsOf(link);
  return { code: params.get('code'), userId: params.get('client_id'), state: params.get('state'), workspace: params.get('workspace') };
};

module.exports = { SCHEME, isAgentsLink, findAgentsLink, deepLinkKind, authorizeParams };
