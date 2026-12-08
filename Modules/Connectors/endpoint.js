/* Where one connection's MCP server is, for a provider whose address differs per company, region or instance
 * (task 126). A definition's `mcp.url` may name variables in braces, each declared in `mcp.vars`:
 *   - `choices`: one of a fixed list, so every address it can make is known in advance;
 *   - `pattern`: free text, but only letters, digits, `-` and `_`, so it can fill a host label or a path segment and
 *     can never add a dot, slash, port or user part;
 *   - `url: true`: the whole address, pasted, whose host must match one of the definition's `*.` host patterns.
 * A `secret` variable (an address that carries its own key) is kept in the secrets store, never on the row. Whatever
 * the values, the host they make must be one the definition names, so a built-in connector never reaches a host of
 * the person's choosing. */

const VAR_NAME = /^[a-z][a-z0-9_]{0,29}$/;
const PLACEHOLDER = /\{([a-z][a-z0-9_]{0,29})\}/g;
const SAFE_TEXT = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_URL = 500;
const KIND = Object.freeze({ CHOICE: 'choice', TEXT: 'text', URL: 'url' });

class EndpointError extends Error {
    constructor(code, message) { super(message); this.name = 'EndpointError'; this.status = 400; this.code = code; }
}

const isPlainObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const varsOf = (definition) => (definition && definition.mcp && isPlainObject(definition.mcp.vars) ? definition.mcp.vars : {});
const hasVars = (definition) => Object.keys(varsOf(definition)).length > 0;
const kindOf = (spec) => {
    if (spec.url === true) return KIND.URL;
    return Array.isArray(spec.choices) ? KIND.CHOICE : KIND.TEXT;
};
const placeholdersIn = (template) => [...String(template || '').matchAll(PLACEHOLDER)].map((match) => match[1]);

const isPattern = (entry) => String(entry).startsWith('*.');
/* `*.zohomcp.com` admits exactly one more label, so `a.b.zohomcp.com` and `zohomcp.com` itself are both refused. */
const hostAllowed = (hosts, host) => (hosts || []).some((entry) => {
    const text = String(entry).toLowerCase();
    if (!isPattern(text)) return text === host;
    const suffix = text.slice(1);
    const label = host.endsWith(suffix) ? host.slice(0, -suffix.length) : '';
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label);
});

const parseHttps = (text) => {
    try {
        const url = new URL(text);
        return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
    } catch (e) {
        return null;
    }
};

/* Problems with a definition's variables, for validate.js. A sample value stands in for each variable, so the host a
 * template makes can be checked against egressHosts before any person fills it in. */
const definitionProblems = (definition, hosts) => {
    const vars = varsOf(definition);
    const template = String((definition.mcp || {}).url || '');
    const named = placeholdersIn(template);
    const problems = [];
    Object.entries(vars).forEach(([name, spec]) => {
        if (!VAR_NAME.test(name)) problems.push(`mcp.vars.${name} needs a lower-case name`);
        if (!isPlainObject(spec)) { problems.push(`mcp.vars.${name} must be an object`); return; }
        if (!named.includes(name)) problems.push(`mcp.vars.${name} is not used in mcp.url`);
        const kind = kindOf(spec);
        if (kind === KIND.CHOICE && !(spec.choices.length && spec.choices.every((choice) => typeof choice === 'string' && /^[a-z0-9.-]{1,100}$/.test(choice)))) {
            problems.push(`mcp.vars.${name}.choices must be lower-case host parts`);
        }
        if (kind === KIND.TEXT) {
            try { new RegExp(String(spec.pattern)); } catch (e) { problems.push(`mcp.vars.${name}.pattern is not a pattern`); }
            if (typeof spec.pattern !== 'string') problems.push(`mcp.vars.${name}.pattern is missing`);
        }
        if (kind === KIND.URL && template !== `{${name}}`) problems.push(`mcp.vars.${name} is a whole address, so mcp.url must be {${name}} alone`);
        if (spec.secret !== undefined && spec.secret !== true) problems.push(`mcp.vars.${name}.secret must be true or left out`);
    });
    named.filter((name) => !vars[name]).forEach((name) => problems.push(`mcp.url names {${name}}, which mcp.vars does not declare`));
    if (problems.length) return problems;
    const urlVar = Object.entries(vars).find(([, spec]) => kindOf(spec) === KIND.URL);
    if (urlVar) {
        if (!hosts.some(isPattern)) problems.push(`mcp.vars.${urlVar[0]} needs a *. host pattern in egressHosts`);
        return problems;
    }
    const samples = (pick) => Object.fromEntries(Object.entries(vars).map(([name, spec]) => [name, kindOf(spec) === KIND.CHOICE ? pick(spec.choices) : 'sample']));
    const choiceSets = Object.values(vars).filter((spec) => kindOf(spec) === KIND.CHOICE).map((spec) => spec.choices);
    const tries = choiceSets.length ? choiceSets[0].map((_, index) => samples((choices) => choices[Math.min(index, choices.length - 1)])) : [samples(() => '')];
    tries.forEach((values) => {
        const url = parseHttps(template.replace(PLACEHOLDER, (all, name) => values[name]));
        if (!url) problems.push('mcp.url does not make an https address');
        else if (!hostAllowed(hosts, url.hostname)) problems.push(`mcp.url host ${url.hostname} is not in egressHosts`);
    });
    return problems;
};

/* What the connect screen is told: each variable's name, kind and choices. Never a value. */
const publicVars = (definition) => Object.entries(varsOf(definition)).map(([name, spec]) => ({
    name, kind: kindOf(spec), ...(kindOf(spec) === KIND.CHOICE ? { choices: [...spec.choices] } : {}), secret: spec.secret === true,
}));

const bad = (name) => new EndpointError('bad_vars', `That ${name} cannot be used for this connector.`);

/* The values a person gave, checked against their declaration and split into what the row may keep and what goes to
 * the secrets store. Unknown names are dropped; a missing one is refused. */
const readVars = (definition, given) => {
    const vars = varsOf(definition);
    const input = isPlainObject(given) ? given : {};
    const plain = {};
    const secret = {};
    Object.entries(vars).forEach(([name, spec]) => {
        const value = typeof input[name] === 'string' ? input[name].trim() : '';
        if (!value) throw new EndpointError('vars_missing', `Give the ${name} for this connector.`);
        const kind = kindOf(spec);
        if (kind === KIND.CHOICE && !spec.choices.includes(value)) throw bad(name);
        if (kind === KIND.TEXT && !(SAFE_TEXT.test(value) && new RegExp(spec.pattern).test(value))) throw bad(name);
        if (kind === KIND.URL) {
            const url = value.length <= MAX_URL ? parseHttps(value) : null;
            if (!url || !hostAllowed(definition.egressHosts, url.hostname)) throw bad(name);
        }
        (spec.secret === true ? secret : plain)[name] = value;
    });
    return { plain, secret };
};

/* The address and the hosts one call may reach. A connection with its own address reaches that host alone, not the
 * other sites or the sign-in host its definition also names. */
const resolve = (definition, values = {}) => {
    if (!hasVars(definition)) return { url: definition.mcp.url, hosts: [...definition.egressHosts] };
    const vars = varsOf(definition);
    const { plain, secret } = readVars(definition, values);
    const all = { ...plain, ...secret };
    const urlVar = Object.keys(vars).find((name) => kindOf(vars[name]) === KIND.URL);
    const text = urlVar ? all[urlVar] : definition.mcp.url.replace(PLACEHOLDER, (whole, name) => all[name]);
    const url = parseHttps(text);
    if (!url || !hostAllowed(definition.egressHosts, url.hostname)) throw new EndpointError('host_refused', `${definition.name} cannot be reached at that address.`);
    url.hash = '';
    return { url: url.href, hosts: [url.hostname] };
};

/* A fixed address needs no lookup; only a connection with its own address is read for it. */
const fixedOr = async (definition, { companyId, connectionId }) => (hasVars(definition)
    ? require('./connection').endpointOf({ companyId, connectionId, definition })
    : { url: definition.mcp.url, hosts: [...definition.egressHosts] });

module.exports = { KIND, fixedOr, EndpointError, hasVars, publicVars, readVars, resolve, hostAllowed, isPattern, definitionProblems };
