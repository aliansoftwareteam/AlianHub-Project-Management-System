const { named } = require('../Agents/connectors/flag');
const registry = require('./registry');
const endpoint = require('./endpoint');
const apps = require('./apps');
const connection = require('./connection');
const connectPolicy = require('./connectPolicy');
const customFlag = require('./customFlag');
const customReview = require('./customReview');
const customServers = require('./customServers');
const tools = require('./tools');
const { defaultPermission } = require('./connectionTools');

// Which tools can be shown without a connection: our own catalog's, a custom app's reviewed ones, or none until the server is asked.
const TOOLS_FROM = Object.freeze({ CATALOG: 'catalog', REVIEWED: 'reviewed', CONNECTION: 'connection' });

const viewOf = ({ key, access, label = '', name = '', description = '', on = true }) => ({
    key, tool: name || key, label, description, access, permission: defaultPermission(access), on,
});

const catalogPreview = (provider) => tools.all()
    .filter((tool) => tool.provider === provider && !tool.custom)
    .map((tool) => viewOf({ key: tool.key, access: tool.kind, label: tool.label, description: tool.input.description, on: tools.isOn(tool) }));

const reviewedPreview = async (companyId, provider) => {
    const entry = (await customReview.offeredTools(companyId)).find((found) => found.definition.id === provider);
    return ((entry && entry.tools) || []).map((row) => viewOf({ key: `${provider}.${row.tool}`, access: row.access, name: row.label, description: row.description }));
};

const toolsOf = async (companyId, definition) => {
    if (definition.custom) return { toolsFrom: TOOLS_FROM.REVIEWED, tools: await reviewedPreview(companyId, definition.id) };
    const preview = catalogPreview(definition.id);
    return { toolsFrom: preview.length || definition.transport !== 'mcp' ? TOOLS_FROM.CATALOG : TOOLS_FROM.CONNECTION, tools: preview };
};

const signInsOf = async (companyId, definition) => (definition.custom
    ? [...definition.signIns]
    : registry.signIns(definition.id, { companyApps: await apps.companyProviders(companyId) }));

const isListed = (definition) => (definition.custom ? customFlag.on() : named().includes(definition.id));

const customFieldsOf = async (companyId, definition) => {
    if (!definition.custom) return {};
    const row = await customServers.findRow(companyId, definition.serverId);
    if (!row) return { awaitingApproval: false, icon: '' };
    // The page is read once and then kept, so an icon not looked for yet is waited for (at most a few seconds, once a week).
    return { awaitingApproval: Boolean(row.awaitingApproval), icon: row.icon || await customServers.refreshIcon(companyId, row) };
};

/* One connector as its page shows it, to a person with a seat: never a token or a handle. */
const read = async ({ companyId, userId, provider }) => {
    const definition = await connection.definitionFor(companyId, provider);
    if (!definition || !isListed(definition)) return null;
    const held = await connection.describe(companyId, userId, definition.id);
    if (definition.custom && held.connected) await customReview.acceptAll({ companyId, provider: definition.id, userId });
    return {
        provider: definition.id,
        name: definition.name,
        custom: Boolean(definition.custom),
        offered: await connection.isOffered(companyId, definition.id),
        // A whole-address variable has no address to show until a member gives theirs.
        source: { url: endpoint.publicVars(definition).some((spec) => spec.kind === endpoint.KIND.URL) ? '' : (definition.mcp && definition.mcp.url) || '', hosts: [...(definition.egressHosts || [])] },
        signIn: await signInsOf(companyId, definition),
        ...(await connection.publicVarsFor({ companyId, userId, definition })),
        products: Object.keys(definition.products),
        connection: held,
        allowed: await connectPolicy.stateFor({ companyId, userId, provider: definition.id }),
        ...(await toolsOf(companyId, definition)),
        ...(await customFieldsOf(companyId, definition)),
    };
};

module.exports = { TOOLS_FROM, read };
