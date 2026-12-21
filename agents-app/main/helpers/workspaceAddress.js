const HOSTED_DOMAIN = 'alianhub.com';
const SUBDOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

const isLocalHost = (hostname) => {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost');
};

const withScheme = (text) => {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return text;
  const host = text.split(/[/:?#]/)[0];
  return `${isLocalHost(host) ? 'http' : 'https'}://${text}`;
};

/* A session sent over plain http to another machine can be read on the way, so http is only
 * accepted for this computer (a local development server). */
const normaliseWorkspaceAddress = (input) => {
  const text = String(input == null ? '' : input).trim();
  if (!text) return { ok: false, reason: 'empty' };
  const full = SUBDOMAIN.test(text) && !isLocalHost(text) ? `https://${text.toLowerCase()}.${HOSTED_DOMAIN}` : withScheme(text);
  let parsed;
  try {
    parsed = new URL(full);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (!['https:', 'http:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) return { ok: false, reason: 'invalid' };
  if (parsed.protocol === 'http:' && !isLocalHost(parsed.hostname)) return { ok: false, reason: 'insecure' };
  const path = parsed.pathname.replace(/\/index\.html?$/i, '').replace(/\/+$/, '');
  return { ok: true, url: `${parsed.protocol}//${parsed.host}${path}` };
};

module.exports = { HOSTED_DOMAIN, isLocalHost, normaliseWorkspaceAddress };
