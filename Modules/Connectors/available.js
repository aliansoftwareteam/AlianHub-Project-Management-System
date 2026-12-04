const registry = require('./registry');
const tools = require('./tools');
const connections = require('./resolveConnection');
const connectionTools = require('./connectionTools');
const toolPermissions = require('./toolPermissions');
const chatGrants = require('./chatGrants');

// The one place AI chat and agents learn which connector tools a person can use, so they never disagree.

const PURPOSE = Object.freeze({ ASK: 'ask', AGENT: 'agent' });
const LEFT_OUT = Object.freeze({ BLOCKED: 'blocked', CHANGED: 'changed', GONE: 'gone', UNUSABLE: 'unusable', APPROVAL: 'approval' });
const { STATUS, PERMISSION } = connectionTools;

const catalogOf = (provider) => tools.all().filter((tool) => tool.provider === provider);

const isLive = (provider) => !catalogOf(provider).length && Boolean(connectionTools.liveDefinition(provider));

const known = () => {
    const names = new Map(tools.all().map((tool) => [tool.provider, tool.definition.name]));
    registry.list().filter((definition) => isLive(definition.id)).forEach((definition) => names.set(definition.id, definition.name));
    return names;
};

const isOn = (provider) => (isLive(provider) ? tools.providerOn(provider) : catalogOf(provider).some(tools.isOn));

const appOf = (provider, name, status, extra = {}) => ({ provider, name, status, connectionId: '', tools: [], leftOut: [], blocked: [], ...extra });

// AI chat is shown a Blocked tool so it can say so instead of reaching for another; an agent never is.
const showsBlocked = (purpose) => purpose === PURPOSE.ASK;

/* An agent run cannot stop for a read to be approved, so it leaves out a read that asks first; AI chat keeps it and
 * files it for its owner's card, or runs it where "Allow for this chat" was granted. */
const waitsForOwner = (kind, permission, purpose) => purpose === PURPOSE.AGENT && kind === tools.KIND.READ
    && (permission === PERMISSION.APPROVAL || permission === PERMISSION.CHAT);

const allowedHere = (grants, connectionId) => (tool) => grants.some((g) => g.key === (tool.permissionKey || tool.key) && g.connectionId === String(connectionId));

const catalogApp = async ({ companyId, userId, provider, name, purpose, grants }) => {
    let connection;
    try {
        connection = await connections.resolveConnection({ companyId: String(companyId), userId: String(userId), provider });
    } catch (error) {
        if (error && error.name === 'ConnectorError') return appOf(provider, name, error.code || STATUS.NOT_CONNECTED);
        throw error;
    }
    const usable = [];
    const leftOut = [];
    const blocked = [];
    catalogOf(provider).filter(tools.isOn).forEach((tool) => {
        const permission = toolPermissions.permissionOf(tool, connection);
        if (permission === PERMISSION.BLOCKED && allowedHere(grants, connection.connectionId)(tool)) usable.push(Object.freeze({ ...tool, permission }));
        else if (permission === PERMISSION.BLOCKED) {
            leftOut.push({ key: tool.key, kind: tool.kind, reason: LEFT_OUT.BLOCKED });
            if (showsBlocked(purpose)) blocked.push(Object.freeze({ ...tool, permission }));
        } else if (waitsForOwner(tool.kind, permission, purpose)) leftOut.push({ key: tool.key, kind: tool.kind, reason: LEFT_OUT.APPROVAL });
        else usable.push(Object.freeze({ ...tool, permission }));
    });
    return appOf(provider, name, STATUS.OK, { connectionId: String(connection.connectionId), tools: usable, leftOut, blocked });
};

const reasonLeftOut = (view, purpose) => {
    if (view.gone) return LEFT_OUT.GONE;
    if (!view.usable) return LEFT_OUT.UNUSABLE;
    if (view.permission === PERMISSION.BLOCKED) return LEFT_OUT.BLOCKED;
    if (purpose === PURPOSE.AGENT && view.changed) return LEFT_OUT.CHANGED;
    if (waitsForOwner(view.access, view.permission, purpose)) return LEFT_OUT.APPROVAL;
    return '';
};

const liveApp = async ({ companyId, userId, provider, name, purpose, timeoutMs, grants }) => {
    const [listing] = await connectionTools.listMine({ companyId, userId, providers: [provider], timeoutMs });
    if (listing.status !== STATUS.OK) return appOf(provider, name, listing.status);
    const definition = connectionTools.liveDefinition(provider);
    const usable = [];
    const leftOut = [];
    const blocked = [];
    const granted = allowedHere(grants, listing.connectionId);
    listing.tools.forEach((view) => {
        const inChat = view.permission === PERMISSION.BLOCKED && view.usable && !view.gone && granted({ key: view.key });
        const reason = inChat ? '' : reasonLeftOut(view, purpose);
        if (reason) leftOut.push({ key: view.key, kind: view.access, reason });
        else usable.push(connectionTools.runnableOfView(definition, view));
        if (reason === LEFT_OUT.BLOCKED && showsBlocked(purpose)) blocked.push(connectionTools.runnableOfView(definition, view));
    });
    return appOf(provider, name, STATUS.OK, { connectionId: String(listing.connectionId), tools: usable, leftOut, blocked });
};

const fits = ({ kind, product }) => (entry) => (!kind || entry.kind === kind) && (!product || entry.product === undefined || entry.product === product);

const providersAsked = (provider, names) => {
    if (provider === undefined || provider === null || provider === '') return [...names.keys()].filter(isOn).sort();
    return [...new Set((Array.isArray(provider) ? provider : [provider]).map(String))].filter((id) => names.has(id));
};

/* `provider` left out means every app switched on here. An app that is unreachable, not connected or switched off is
 * reported as that, never as having no tools. A Blocked tool is never in `tools`, unless its owner allowed it for the
 * AI chat `threadId`; for AI chat the others are in `blocked`. */
const available = async ({ companyId, userId, kind, provider, product, purpose = PURPOSE.ASK, timeoutMs = connectionTools.LIST_TIMEOUT_MS, threadId = '' } = {}) => {
    const names = known();
    const grants = purpose === PURPOSE.ASK && threadId && userId ? await chatGrants.grantsOf({ companyId, userId, threadId }) : [];
    const apps = await Promise.all(providersAsked(provider, names).map((id) => {
        const name = names.get(id);
        if (!isOn(id)) return appOf(id, name, STATUS.OFF);
        if (!userId) return appOf(id, name, STATUS.NOT_CONNECTED);
        return isLive(id)
            ? liveApp({ companyId, userId, provider: id, name, purpose, timeoutMs, grants })
            : catalogApp({ companyId, userId, provider: id, name, purpose, grants });
    }));
    const keep = fits({ kind, product });
    const narrowed = apps.map((app) => ({ ...app, tools: app.tools.filter(keep), blocked: app.blocked.filter(keep), leftOut: app.leftOut.filter((entry) => !kind || entry.kind === kind) }));
    return {
        apps: narrowed,
        tools: narrowed.flatMap((app) => app.tools),
        unavailable: narrowed.filter((app) => app.status !== STATUS.OK).map(({ provider: id, name, status }) => ({ provider: id, name, status })),
    };
};

module.exports = { PURPOSE, LEFT_OUT, STATUS, available, known, isLive };
