const connectorTools = require('../Connectors/tools');
const connectionTools = require('../Connectors/connectionTools');

// Which connected apps, and which of their tools, an agent may use (FR-61 of task 056). Nothing ticked means none:
// an agent row without the field, or with an empty list, reads from and proposes to no app.

const MAX_ENTRIES = 100;
const SERVER_TOOL = /^[A-Za-z0-9_.\-/]{1,128}$/;
const CUSTOM_APPS_NAME = 'Your workspace\'s own apps';

const invalid = (message) => Object.assign(new Error(message), { status: 400 });

const toolsOf = (provider) => connectorTools.all().filter((tool) => tool.provider === provider);

const providerOfKey = (key) => connectionTools.splitKey(key).provider;

const liveApp = (provider) => (toolsOf(provider).length ? null : connectionTools.liveDefinition(provider));

const appOfKey = (key) => {
    const tool = connectorTools.get(key);
    if (tool) return { provider: tool.provider, name: tool.definition.name };
    const { provider, tool: name } = connectionTools.splitKey(key);
    const definition = liveApp(provider);
    return definition && SERVER_TOOL.test(name) ? { provider, name: definition.name } : null;
};

const grouped = (keys) => {
    const byProvider = new Map();
    keys.forEach((key) => {
        const app = appOfKey(key);
        if (!app) return;
        byProvider.set(app.provider, new Set([...(byProvider.get(app.provider) || []), String(key)]));
    });
    return [...byProvider.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([provider, tools]) => ({ provider, tools: [...tools].sort() }));
};

/* Every tool an agent is ticked for, each once. */
const tickedKeys = (connectors) => [...new Set((Array.isArray(connectors) ? connectors : [])
    .filter((entry) => entry && Array.isArray(entry.tools))
    .flatMap((entry) => entry.tools.map(String).filter((key) => key.startsWith(`${entry.provider}.`))))];

const isTicked = (connectors, key) => tickedKeys(connectors).includes(String(key));

/* A provider or tool this server does not load is refused rather than stored as a tick that never matches. A tool
 * of a provider that is switched off may stay ticked: the run refuses it while it is off. A live app lists its tools
 * per connection, so any well-formed tool of it may be ticked, and the job finds it on its owner's connection. Only a
 * job on its owner's PC reads a live app (Mcp/jobApps.js); a server run has readers for catalog tools alone, so a new
 * tick on a live tool is refused for an agent that runs on the server. One the agent already holds is kept, or it
 * would block every later save of the ticks. */
const toStore = (list, { held = [], runsOn = '' } = {}) => {
    if (!Array.isArray(list) || list.length > MAX_ENTRIES) throw invalid('connectors must be a list of { provider, tools }.');
    const keys = [];
    list.forEach((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry) || !Array.isArray(entry.tools)) throw invalid('Each connector is { provider, tools } with tools as a list.');
        const provider = String(entry.provider || '');
        const live = liveApp(provider);
        const known = toolsOf(provider);
        if (!live && !known.length) throw invalid(`"${provider.slice(0, 60)}" is not a connected app this server has.`);
        entry.tools.forEach((key) => {
            const text = String(key);
            if (live && !(providerOfKey(text) === provider && SERVER_TOOL.test(connectionTools.splitKey(text).tool))) throw invalid(`"${text.slice(0, 120)}" is not a tool of ${live.name}.`);
            if (live && runsOn !== require('./runs').RUNS_ON.COMPUTER && !isTicked(held, text)) throw invalid(`Only an agent on your PC can use ${live.name} for now, so its tools cannot be ticked for this agent.`);
            if (!live && !known.some((tool) => tool.key === text)) throw invalid(`"${text.slice(0, 120)}" is not a tool of ${known[0].definition.name}.`);
            keys.push(text);
        });
    });
    return grouped(keys);
};

/* '' when the agent may use the tool; otherwise what the person reads. A key that is no connector tool is not ours to refuse. */
const refusalFor = (connectors, key) => {
    const app = appOfKey(key);
    if (!app || isTicked(connectors, key)) return '';
    const providerTicked = (Array.isArray(connectors) ? connectors : []).some((entry) => entry && entry.provider === app.provider);
    return providerTicked
        ? `This agent may use ${app.name}, but not this tool. Tick it in the agent's settings.`
        : `This agent is not allowed to use ${app.name}. Tick it in the agent's settings.`;
};

// A live app lists tools per connection, so only a tool AlianHub itself dropped is certainly gone for everyone.
const missingReason = (key, { everyone = false } = {}) => {
    const { provider, tool } = connectionTools.splitKey(key);
    const app = appOfKey(key) || { name: provider || String(key) };
    const name = tool || key;
    return everyone
        ? `This agent is ticked for ${name} on ${app.name}, but ${app.name} no longer offers it. Remove the tick in the agent's settings.`
        : `This agent is ticked for ${name} on ${app.name}, but the ${app.name} connection this run uses does not offer it. If ${app.name} no longer offers it to anyone, remove the tick in the agent's settings.`;
};

const listOf = (value) => (Array.isArray(value) ? value : []);

/* The apps an agent's changes would send something to, in the order they first appear. */
const appsWrittenTo = (changes) => {
    const { isWrite } = require('../Connectors/writes');
    const apps = new Map();
    listOf(changes).forEach((change) => {
        const app = change && isWrite(change.action) && appOfKey(change.action);
        if (app && !apps.has(app.provider)) apps.set(app.provider, app);
    });
    return [...apps.values()];
};

const namesOf = (apps) => apps.map((app) => app.name).join(' and ');

/* An agent has no one to ask which app to use, so changes bound for more than one app wait for a person to keep one. */
const appChoiceOf = (changes) => {
    const apps = appsWrittenTo(changes);
    return apps.length > 1 ? apps : null;
};

const appChoiceReason = (apps) => `These changes go to ${namesOf(apps)}, and an agent does not choose between apps. Decline this, then leave only the app to use ticked in the agent's settings.`;

/* The connector tools a skill reads or proposes, from a stored document or a compiled built-in skill. */
const keysOfSkill = (doc) => [
    ...listOf(doc && doc.gather).map((step) => step && step.reader),
    ...listOf(doc && doc.reads),
    ...listOf(doc && doc.emit).map((mapping) => mapping && mapping.action),
    ...listOf(doc && doc.emits),
].filter(Boolean).map(String).filter((key) => connectorTools.get(key));

const ticksForSkills = (docs) => grouped([...new Set((docs || []).flatMap(keysOfSkill))]);

const toolView = (tool) => ({
    key: tool.key,
    label: tool.label,
    kind: tool.kind,
    product: tool.product,
    live: Boolean(tool.live),
    description: String(tool.description || (tool.input && tool.input.description) || ''),
});

/* A REST app's tools do not depend on a connection, so a viewer who has not connected it can still tick them. */
const toolsShown = (app, lookup) => (app.status === lookup.STATUS.OK ? app.tools : toolsOf(app.provider).filter(connectorTools.isOn));

/* A workspace's own MCP servers are reached through three shared tools (Connectors/customTools.js), each call naming
 * its server and running on the caller's own connection to it, so they are given to an agent together. */
const customApp = async (companyId) => {
    const customTools = require('../Connectors/customTools');
    if (!customTools.isOn()) return null;
    const servers = await require('../Connectors/customServers').offered(companyId);
    if (!servers.length) return null;
    return {
        provider: customTools.PROVIDER, name: CUSTOM_APPS_NAME, status: require('../Connectors/available').STATUS.OK, live: false, custom: true,
        servers: servers.map((definition) => definition.name).sort((a, b) => a.localeCompare(b)), tools: toolsOf(customTools.PROVIDER).map(toolView), leftOut: [],
    };
};

/* The apps this workspace offers, as its Connectors screen lists them (named in CONNECTORS with a way to sign in, and
 * its own MCP servers), each with the tools the viewer's own connection allows. `provider` narrows it to one app. */
const offered = async (companyId, userId, { provider = '' } = {}) => {
    const lookup = require('../Connectors/available');
    const customTools = require('../Connectors/customTools');
    const companyApps = await require('../Connectors/apps').companyProviders(companyId);
    const ids = require('../Connectors/registry').offered({ companyApps }).map((definition) => definition.id).filter((id) => !provider || id === provider);
    const [found, custom] = await Promise.all([
        ids.length ? lookup.available({ companyId, userId, provider: ids, purpose: lookup.PURPOSE.AGENT }) : { apps: [] },
        !provider || provider === customTools.PROVIDER ? customApp(companyId) : null,
    ]);
    const apps = found.apps
        .filter((app) => app.status !== lookup.STATUS.OFF)
        .map((app) => ({ provider: app.provider, name: app.name, status: app.status, live: lookup.isLive(app.provider), tools: toolsShown(app, lookup).map(toolView), leftOut: app.leftOut }))
        .filter((app) => app.status !== lookup.STATUS.OK || app.tools.length || app.leftOut.length);
    return [...apps, ...(custom ? [custom] : [])].sort((a, b) => a.name.localeCompare(b.name));
};

module.exports = { toStore, tickedKeys, isTicked, refusalFor, missingReason, keysOfSkill, ticksForSkills, offered, appsWrittenTo, appChoiceOf, appChoiceReason };
