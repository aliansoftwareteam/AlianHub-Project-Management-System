const ID = /^[a-z][a-z0-9_]{0,39}$/;
const URL_KEYS = Object.freeze(['authorizeUrl', 'tokenUrl', 'revokeUrl']);
const CREDENTIAL_KEYS = Object.freeze(['clientId', 'clientSecret', 'client_id', 'client_secret']);
const PKCE = Object.freeze(['S256']);
const SCOPE_PARAM = /^[a-z_]{1,40}$/;
const SCOPE_SEPARATORS = Object.freeze([' ', ',']);
const REVOKE_WITH = Object.freeze(['refresh', 'access']);
const TRANSPORT = Object.freeze({ API: 'api', MCP: 'mcp' });
const REGISTRATION = Object.freeze(['dynamic', 'metadata_document']);
const REGISTRATION_AUTH = Object.freeze(['none', 'client_secret_post']);
const TOKEN_AUTH = Object.freeze(['client_secret_post', 'client_secret_basic']);

const endpoint = require('./endpoint');

const isPlainObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isTextList = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);
const HOST_PATTERN = /^\*\.[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const hostOf = (url) => {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' ? parsed.hostname : null;
    } catch (e) {
        return null;
    }
};

/* A client a server registers for itself has no secret, so PKCE is what ties the token to the attempt. */
const registrationProblems = (auth, hosts) => {
    if (auth.registration === undefined) return auth.registrationUrl === undefined ? [] : ['auth.registrationUrl is set but auth.registration is not'];
    if (!REGISTRATION.includes(auth.registration)) return ['auth.registration must be dynamic, metadata_document or left out'];
    if (auth.registration === 'metadata_document') {
        return [
            ...(auth.registrationUrl === undefined ? [] : ['auth.registration metadata_document takes no registrationUrl']),
            ...(auth.registrationAuth === undefined ? [] : ['auth.registration metadata_document takes no registrationAuth']),
            ...(auth.pkce === 'S256' ? [] : ['auth.registration needs pkce S256']),
        ];
    }
    const problems = [];
    const host = hostOf(auth.registrationUrl);
    if (!host) problems.push('auth.registrationUrl is not an https URL');
    else if (!hosts.includes(host)) problems.push(`auth.registrationUrl host ${host} is not in egressHosts`);
    if (auth.pkce !== 'S256') problems.push('auth.registration needs pkce S256');
    if (auth.registrationAuth !== undefined && !REGISTRATION_AUTH.includes(auth.registrationAuth)) problems.push('auth.registrationAuth must be none or client_secret_post');
    return problems;
};

/* A provider reached by a pasted key alone has no sign-in address to declare. */
const isTokenOnly = (auth) => isPlainObject(auth) && auth.personalToken === true && auth.authorizeUrl === undefined && auth.tokenUrl === undefined;
const signsIn = (auth) => isPlainObject(auth) && auth.none !== true && !isTokenOnly(auth);

const accountProblems = (definition, hosts) => {
    const { account, readAccount, auth } = definition;
    const problems = [];
    if (account !== undefined) {
        const host = isPlainObject(account) ? hostOf(account.url) : null;
        if (!host) problems.push('account.url is not an https URL');
        else if (!hosts.includes(host)) problems.push(`account.url host ${host} is not in egressHosts`);
        if (!isPlainObject(account) || typeof account.read !== 'function') problems.push('account.read is not a function');
    }
    const unread = readAccount === undefined ? account === undefined && signsIn(auth) : typeof readAccount !== 'function';
    if (unread) problems.push('readAccount is not a function');
    // An MCP server checks a pasted key by listing its tools, so only an API provider needs an account to read.
    if (isPlainObject(auth) && auth.personalToken === true && account === undefined && definition.transport !== TRANSPORT.MCP) {
        problems.push('auth.personalToken needs account, to name the account a pasted token belongs to');
    }
    return problems;
};

const OPEN_KEYS = Object.freeze([...URL_KEYS, 'registration', 'registrationUrl', 'personalToken', 'pkce', 'baseScopes']);

/* A server anyone may call holds no token: no sign-in address and no other way in may be declared beside it. */
const openProblems = (auth) => {
    const problems = OPEN_KEYS.filter((key) => auth[key] !== undefined).map((key) => `auth.none leaves out auth.${key}`);
    return auth.none === true ? problems : ['auth.none must be true or left out', ...problems];
};

/* A server that names its own sign-in is read for it at each connection's address, so nothing of it is declared. */
const DISCOVERED_KEYS = Object.freeze([...URL_KEYS, 'registration', 'registrationUrl', 'personalToken', 'none']);
const discoverProblems = (auth) => {
    const problems = DISCOVERED_KEYS.filter((key) => auth[key] !== undefined).map((key) => `auth.discover leaves out auth.${key}`);
    if (auth.discover !== true) problems.push('auth.discover must be true or left out');
    if (auth.pkce !== 'S256') problems.push('auth.discover needs pkce S256');
    return problems;
};

const authProblems = (auth, hosts) => {
    if (!isPlainObject(auth)) return ['auth is missing'];
    if (auth.none !== undefined) return openProblems(auth);
    if (auth.discover !== undefined) return discoverProblems(auth);
    const problems = [];
    URL_KEYS.forEach((key) => {
        if ((key === 'revokeUrl' || isTokenOnly(auth)) && auth[key] === undefined) return;
        const host = hostOf(auth[key]);
        if (!host) problems.push(`auth.${key} is not an https URL`);
        else if (!hosts.includes(host)) problems.push(`auth.${key} host ${host} is not in egressHosts`);
    });
    if (auth.pkce != null && !PKCE.includes(auth.pkce)) problems.push('auth.pkce must be S256 or empty');
    if (auth.extraParams !== undefined && !(isPlainObject(auth.extraParams) && Object.values(auth.extraParams).every((v) => typeof v === 'string'))) {
        problems.push('auth.extraParams must map names to strings');
    }
    if (auth.baseScopes !== undefined && !(Array.isArray(auth.baseScopes) && auth.baseScopes.every(isText))) problems.push('auth.baseScopes must be a list of scopes');
    if (auth.scopeParam !== undefined && !SCOPE_PARAM.test(String(auth.scopeParam))) problems.push('auth.scopeParam must be a parameter name');
    if (auth.scopeSeparator !== undefined && !SCOPE_SEPARATORS.includes(auth.scopeSeparator)) problems.push('auth.scopeSeparator must be a space or a comma');
    if (auth.tokenAnswer !== undefined && typeof auth.tokenAnswer !== 'function') problems.push('auth.tokenAnswer is not a function');
    if (auth.revokeWith !== undefined && !REVOKE_WITH.includes(auth.revokeWith)) problems.push('auth.revokeWith must be refresh or access');
    if (auth.tokenAuth !== undefined && !TOKEN_AUTH.includes(auth.tokenAuth)) problems.push('auth.tokenAuth must be client_secret_post or client_secret_basic');
    problems.push(...registrationProblems(auth, hosts));
    if (auth.personalToken !== undefined && auth.personalToken !== true) problems.push('auth.personalToken must be true or left out');
    if (auth.noRefresh !== undefined && auth.noRefresh !== true) problems.push('auth.noRefresh must be true or left out');
    CREDENTIAL_KEYS.filter((key) => auth[key] !== undefined).forEach((key) => problems.push(`auth.${key} must not be in the definition`));
    return problems;
};

/* An MCP server may grant access with no scopes at all, so its products may list none. */
const productProblems = (products, { scopesOptional = false } = {}) => {
    if (!isPlainObject(products) || !Object.keys(products).length) return ['products is empty'];
    const scopesFit = (scopes) => isTextList(scopes) || (scopesOptional && Array.isArray(scopes) && scopes.every(isText));
    return Object.entries(products)
        .filter(([name, scopes]) => !ID.test(name) || !scopesFit(scopes))
        .map(([name]) => (scopesOptional ? `product ${name} needs a lower-case name and a list of scopes` : `product ${name} needs a lower-case name and at least one scope`));
};

/* A key inside an address is a secret, and only a connection that holds no OAuth grant keeps one: an OAuth attempt
 * rides on the row until it completes, which a secret must never do. */
const varProblems = (definition, hosts) => {
    const problems = endpoint.definitionProblems(definition, hosts);
    const auth = isPlainObject(definition.auth) ? definition.auth : {};
    const secretVar = endpoint.publicVars(definition).some((spec) => spec.secret);
    if (secretVar && auth.none !== true && auth.personalToken !== true && auth.discover !== true) problems.push('a secret mcp.vars entry needs auth.none, auth.personalToken or auth.discover');
    const urlVar = endpoint.publicVars(definition).some((spec) => spec.kind === endpoint.KIND.URL);
    if (auth.discover === true && !urlVar) problems.push('auth.discover needs a whole pasted address in mcp.vars');
    return problems;
};

const transportProblems = (definition, hosts) => {
    const transport = definition.transport === undefined ? TRANSPORT.API : definition.transport;
    if (!Object.values(TRANSPORT).includes(transport)) return ['transport must be api or mcp'];
    if (transport !== TRANSPORT.MCP) return definition.mcp === undefined ? [] : ['mcp is set but transport is not mcp'];
    if (!isPlainObject(definition.mcp)) return ['mcp.url is not an https URL'];
    if (endpoint.hasVars(definition) || /[{}]/.test(String(definition.mcp.url))) return varProblems(definition, hosts);
    const host = hostOf(definition.mcp.url);
    if (!host) return ['mcp.url is not an https URL'];
    return hosts.includes(host) ? [] : [`mcp.url host ${host} is not in egressHosts`];
};

/* Returns every problem, so one startup log line can name them all. */
const validate = (definition) => {
    if (!isPlainObject(definition)) return ['the file does not export an object'];
    const hosts = isTextList(definition.egressHosts) ? definition.egressHosts : [];
    const problems = [];
    if (!ID.test(String(definition.id || ''))) problems.push('id must be lower-case letters, digits and _');
    if (!isText(definition.name)) problems.push('name is missing');
    if (!hosts.length) problems.push('egressHosts is empty');
    hosts.filter((host) => host.startsWith('*') && !HOST_PATTERN.test(host)).forEach((host) => problems.push(`egressHosts entry ${host} must be *. and at least two labels`));
    if (hosts.some(endpoint.isPattern) && !endpoint.hasVars(definition)) problems.push('a *. host in egressHosts needs mcp.vars to fill it');
    problems.push(...authProblems(definition.auth, hosts));
    problems.push(...transportProblems(definition, hosts));
    problems.push(...productProblems(definition.products, { scopesOptional: definition.transport === TRANSPORT.MCP }));
    problems.push(...accountProblems(definition, hosts));
    if (definition.rateLimit !== undefined && !(isPlainObject(definition.rateLimit) && Array.isArray(definition.rateLimit.statuses) && definition.rateLimit.statuses.every(Number.isInteger))) {
        problems.push('rateLimit.statuses must be a list of HTTP statuses');
    }
    if (definition.answerError !== undefined && typeof definition.answerError !== 'function') problems.push('answerError is not a function');
    if (definition.deadGrantErrors !== undefined && !(Array.isArray(definition.deadGrantErrors) && definition.deadGrantErrors.every(isText))) {
        problems.push('deadGrantErrors must be a list of error codes');
    }
    return problems;
};

module.exports = { validate, isTokenOnly, TRANSPORT };
