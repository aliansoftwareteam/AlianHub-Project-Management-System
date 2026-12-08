const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { Notification_key: { CONNECTOR_TOOL_CHANGED } } = require('../../Config/notificationKey');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const egressContext = require('../Agents/engine/egressContext');
const registry = require('./registry');
const connections = require('./resolveConnection');
const mcpClient = require('./mcpClient');
const endpoint = require('./endpoint');

// What a server says about a tool is outside content: kept bounded, shown as the app's own words, never trusted.

const ACCESS = Object.freeze({ READ: 'read', WRITE: 'write' });
const PERMISSION = Object.freeze({ ALLOW: 'allow', CHAT: 'chat', APPROVAL: 'approval', BLOCKED: 'blocked' });
const PERMISSIONS = Object.freeze(Object.values(PERMISSION));
const STATUS = Object.freeze({
    OK: 'ok', NOT_CONNECTED: 'not_connected', BROKEN: 'broken', UNREACHABLE: 'unreachable', OFF: 'provider_off', ROLE_BLOCKED: 'role_blocked', APPROVAL_NEEDED: 'approval_needed',
});
const LIST_TIMEOUT_MS = 8000;
const DESCRIPTION_MAX = 4000;
const DEFAULT_CAPS = Object.freeze({ read: Object.freeze({ maxItems: 50, maxChars: 8000 }), write: Object.freeze({ maxItems: 1, maxChars: 4000 }) });
const NOTICE_SCOPE = 'connectors';
const STATUS_OF = Object.freeze({ broken: STATUS.BROKEN, provider_off: STATUS.OFF, role_blocked: STATUS.ROLE_BLOCKED, approval_needed: STATUS.APPROVAL_NEEDED });

const refusal = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code, deterministic: true });
const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);
const db = (companyId, data, method) => MongoDbCrudOpration(String(companyId), { type: SCHEMA_TYPE.CONNECTION_TOOLS, data }, method);
const review = () => require('./customReview');
// eslint-disable-next-line no-control-regex
const words = (value) => String(value || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, DESCRIPTION_MAX);

const liveDefinition = (provider) => {
    const definition = registry.get(provider);
    return definition && definition.transport === 'mcp' ? definition : null;
};

const keyOf = (provider, tool) => `${provider}.${tool}`;

const splitKey = (key) => {
    const text = String(key || '');
    const dot = text.indexOf('.');
    return dot > 0 ? { provider: text.slice(0, dot), tool: text.slice(dot + 1) } : { provider: '', tool: '' };
};

const defaultPermission = (access) => (access === ACCESS.READ ? PERMISSION.ALLOW : PERMISSION.APPROVAL);

const rowsOf = async (companyId, connectionId) => ((await db(companyId, [{ companyId: String(companyId), connectionId: String(connectionId) }], 'find')) || []).map(plain);

// Told once per shape, never once per listing or call, and never fails what found the change.
const tellChanged = async ({ companyId, definition, row }) => {
    if (!row.changed || row.noticedShape === row.shape) return;
    try {
        await db(companyId, [{ _id: row._id }, { $set: { noticedShape: row.shape } }], 'updateOne');
        const { sendNotice } = require('../Inbox/helpers/workspaceNotice');
        await sendNotice(String(companyId), [String(row.userId)], {
            key: CONNECTOR_TOOL_CHANGED, type: NOTICE_SCOPE, scope: NOTICE_SCOPE, label: 'connector tool changed',
            message: `${definition.name} changed its tool ${row.tool}. AI chat still uses it; agents skip it until you look at it on the Connectors screen.`,
            changeData: { provider: definition.id, name: definition.name, tool: row.tool, connectionId: String(row.connectionId) },
        });
    } catch (e) {
        logger.warn(`a changed tool of ${definition.id} was not told to its owner: ${(e && e.name) || 'Error'}`);
    }
};

const fieldsOf = (found) => {
    const inputSchema = review().inputSchemaOf(found);
    return { description: words(found.description), inputSchema: inputSchema || { type: 'object', properties: {} }, usable: Boolean(inputSchema), shape: found.shape };
};

/* Only what differs is written, so listing on every request costs a read when nothing changed. readOnlyHint sorts a
 * tool into Read or Write; a tool the server moves from Read to Write loses Always allow, since that was granted to a
 * read. A row stored before `hinted` was kept has nothing to compare, so it is not flagged for it. */
const sync = async ({ companyId, userId, definition, connectionId, found, carried = [] }) => {
    const rows = await rowsOf(companyId, connectionId);
    const byTool = new Map(rows.map((row) => [row.tool, row]));
    const listed = new Set();
    const out = [];
    const ops = [];
    for (const tool of found.filter((t) => review().TOOL_NAME.test(t.name))) {
        listed.add(tool.name);
        const row = byTool.get(tool.name);
        const hinted = tool.readOnly ? ACCESS.READ : ACCESS.WRITE;
        let next;
        if (!row) {
            const chosen = carried.find((entry) => entry && entry.key === keyOf(definition.id, tool.name) && PERMISSIONS.includes(entry.permission));
            next = {
                companyId: String(companyId), connectionId: String(connectionId), userId: String(userId), provider: definition.id, tool: tool.name,
                ...fieldsOf(tool), seenShape: tool.shape, changed: false, noticedShape: '', gone: false, access: hinted, hinted,
                permission: chosen ? chosen.permission : defaultPermission(hinted),
            };
        } else {
            const hintFlipped = row.hinted !== undefined && row.hinted !== hinted;
            const nowWrites = hinted === ACCESS.WRITE && row.access !== ACCESS.WRITE;
            next = {
                ...row, ...(row.shape === tool.shape ? {} : fieldsOf(tool)), gone: false, hinted, access: hinted,
                changed: row.seenShape !== tool.shape || hintFlipped || Boolean(row.changed),
                ...(nowWrites && row.permission === PERMISSION.ALLOW ? { permission: PERMISSION.APPROVAL } : {}),
            };
        }
        const dirty = !row || ['shape', 'gone', 'changed', 'access', 'hinted', 'permission'].some((field) => row[field] !== next[field]);
        if (dirty) {
            const { _id, ...fields } = next;
            ops.push({ updateOne: { filter: { companyId: String(companyId), connectionId: String(connectionId), tool: tool.name }, update: { $set: fields }, upsert: true } });
        }
        out.push(next);
    }
    if (ops.length) await db(companyId, [ops], 'bulkWrite');
    await Promise.all(out.filter((row) => row.changed && row._id).map((row) => tellChanged({ companyId, definition, row })));
    const withdrawn = rows.filter((row) => !listed.has(row.tool));
    const newlyGone = withdrawn.filter((row) => !row.gone);
    if (newlyGone.length) await db(companyId, [{ companyId: String(companyId), connectionId: String(connectionId), tool: { $in: newlyGone.map((row) => row.tool) } }, { $set: { gone: true } }], 'updateMany');
    return { rows: out, withdrawn };
};

const viewOf = (row) => ({
    key: keyOf(row.provider, row.tool),
    tool: row.tool,
    live: true,
    outside: { description: row.description, inputSchema: row.inputSchema },
    usable: row.usable !== false,
    access: row.access,
    permission: PERMISSIONS.includes(row.permission) ? row.permission : defaultPermission(row.access),
    changed: Boolean(row.changed),
    gone: Boolean(row.gone),
});

const failedListing = (provider, status) => ({ provider, status, tools: [] });

const LISTING_FAILED = (name, tool, status) => {
    if (status === STATUS.UNREACHABLE) return `${name} could not be reached just now, so ${tool} was not used.`;
    if (status === STATUS.BROKEN) return `${name} is no longer accepting your connection. Reconnect ${name} on Connectors, then ask again.`;
    return `${name} cannot be used on this connection just now, so ${tool} was not used.`;
};

/* What each connection's MCP server last listed. Only a connector's page reuses it (`reuse`), so reopening the page
 * does not wait on the app's server; AI chat and agents always ask the server, and their answer refreshes what is kept. */
const REMOTE_TTL_MS = 5 * 60 * 1000;
const remote = new Map();
const remoteKey = (companyId, connectionId) => `${companyId}:${connectionId}`;

// A server that cannot be reached is said to be unreachable, never unconnected.
const listFor = async ({ companyId, userId, provider, reuse = false }) => {
    const definition = liveDefinition(provider);
    if (!definition) throw new TypeError(`${provider} does not list its tools from an MCP server`);
    let connection;
    try {
        connection = await connections.resolveConnection({ companyId: String(companyId), userId: String(userId), provider });
    } catch (error) {
        if (error && error.name === 'ConnectorError') return failedListing(provider, STATUS_OF[error.code] || STATUS.NOT_CONNECTED);
        throw error;
    }
    const key = remoteKey(companyId, connection.connectionId);
    const kept = reuse ? remote.get(key) : null;
    let found = kept && Date.now() - kept.at < REMOTE_TTL_MS ? kept.found : null;
    let overview = found ? kept.overview : '';
    try {
        if (!found) {
            const token = await connection.getAccessToken();
            const at = await endpoint.fixedOr(definition, { companyId, connectionId: connection.connectionId });
            found = await egressContext.run(
                { companyId: String(companyId), actor: String(userId) },
                () => mcpClient.listTools({ provider, url: at.url, hosts: at.hosts, token, onServer: (text) => { overview = text; } }),
            );
            remote.set(key, { at: Date.now(), found, overview });
        }
    } catch (error) {
        remote.delete(key);
        if (error && error.name === 'ConnectorError') return failedListing(provider, STATUS_OF[error.code] || STATUS.NOT_CONNECTED);
        if (error && error.status === 401) {
            await connections.markBroken({ companyId: String(companyId), connectionId: connection.connectionId, reason: 'mcp_unauthorized' });
            return failedListing(provider, STATUS.BROKEN);
        }
        return failedListing(provider, STATUS.UNREACHABLE);
    }
    const { rows, withdrawn } = await sync({ companyId, userId, definition, connectionId: connection.connectionId, found, carried: connection.toolPermissions || [] });
    return { provider, status: STATUS.OK, connectionId: connection.connectionId, overview, tools: [...rows, ...withdrawn.map((row) => ({ ...row, gone: true }))].map(viewOf) };
};

const withinTime = (work, provider, timeoutMs) => {
    let timer;
    const late = new Promise((resolve) => {
        timer = setTimeout(() => resolve(failedListing(provider, STATUS.UNREACHABLE)), timeoutMs);
        if (timer.unref) timer.unref();
    });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

// Each app is held to its own time, so one slow server holds up none of the others.
const listMine = ({ companyId, userId, providers, timeoutMs = LIST_TIMEOUT_MS }) => Promise.all(providers.map((provider) => withinTime(
    listFor({ companyId, userId, provider }).catch((error) => {
        logger.warn(`tools of ${provider} were not listed: ${(error && error.name) || 'Error'}`);
        return failedListing(provider, STATUS.UNREACHABLE);
    }),
    provider,
    timeoutMs,
)));

const capsOf = (definition, access) => ({ ...DEFAULT_CAPS[access], ...((definition.toolCaps || {})[access] || {}) });

const runnable = (definition, row) => Object.freeze({
    key: keyOf(definition.id, row.tool),
    provider: definition.id,
    definition,
    live: true,
    label: row.tool,
    description: row.description || '',
    kind: row.access,
    product: 'server',
    changed: Boolean(row.changed),
    input: row.inputSchema,
    caps: Object.freeze(capsOf(definition, row.access)),
    mcp: Object.freeze({ tool: row.tool }),
    permission: PERMISSIONS.includes(row.permission) ? row.permission : defaultPermission(row.access),
    run: async ({ input, connection }) => connection.mcp(row.tool, input),
    card: (input) => ({ target: definition.name, title: row.tool, text: JSON.stringify(input, null, 2), rows: [{ label: 'Connectors.card.customTool', value: row.tool }] }),
});

const runnableOfView = (definition, view) => runnable(definition, {
    tool: view.tool, access: view.access, inputSchema: view.outside.inputSchema, description: view.outside.description, permission: view.permission, changed: view.changed,
});

const findRow = async (companyId, connectionId, tool) => plain(await db(companyId, [{ companyId: String(companyId), connectionId: String(connectionId), tool: String(tool) }], 'findOne'));

// Looking at a tool again takes its shape now as seen, so the changed warning clears and agents use it again.
const change = async ({ companyId, connectionId, tool, fields }) => {
    const row = await findRow(companyId, connectionId, tool);
    if (!row) return null;
    const next = {
        ...(fields.permission === undefined ? {} : { permission: fields.permission }),
        ...(fields.lookedAt ? { seenShape: row.shape, changed: false, noticedShape: '' } : {}),
    };
    await db(companyId, [{ _id: row._id }, { $set: next }], 'updateOne');
    return viewOf({ ...row, ...next });
};

// One level for many tools of a connection in two writes, so a whole group is set at once rather than tool by tool.
const setPermissionOf = async ({ companyId, connectionId, tools, permission }) => {
    const filter = { companyId: String(companyId), connectionId: String(connectionId), tool: { $in: tools.map(String) } };
    await db(companyId, [filter, { $set: { permission } }], 'updateMany');
    return ((await db(companyId, [filter], 'find')) || []).map(plain).map(viewOf);
};

const viewOfRow = async (companyId, connectionId, tool) => {
    const row = await findRow(companyId, connectionId, tool);
    return row ? viewOf(row) : null;
};

// An agent skips a tool the server changed until its owner looks at it again; AI chat still uses it.
const toolFor = async ({ companyId, userId, connectionId, key, agent = false }) => {
    const { provider, tool } = splitKey(key);
    const definition = liveDefinition(provider);
    if (!definition) return null;
    let row = await findRow(companyId, connectionId, tool);
    if (!row) {
        // A listing that failed says nothing about the tool, so it is reported as what happened, never as missing.
        const listing = await listFor({ companyId, userId, provider });
        if (listing.status !== STATUS.OK) throw refusal(listing.status, LISTING_FAILED(definition.name, tool, listing.status));
        row = await findRow(companyId, connectionId, tool);
    }
    if (!row || row.gone) throw refusal('tool_missing', `${definition.name} does not offer ${tool}.`);
    if (row.usable === false) throw refusal('tool_off', `${tool} takes details AlianHub cannot check, so it is not used.`);
    if (agent && row.changed) throw refusal('tool_changed', `${definition.name} changed ${tool}, so agents skip it until it is looked at again on the Connectors screen.`);
    return runnable(definition, row);
};

const noteCalled = async ({ companyId, connectionId, definition, tool, shape }) => {
    try {
        const row = await findRow(companyId, connectionId, tool);
        if (!row || row.shape === shape) return;
        const changed = row.seenShape !== shape;
        await db(companyId, [{ _id: row._id }, { $set: { shape, changed, gone: false } }], 'updateOne');
        await tellChanged({ companyId, definition, row: { ...row, shape, changed } });
    } catch (e) {
        logger.warn(`a called tool of ${definition.id} was not recorded: ${(e && e.name) || 'Error'}`);
    }
};

const noteGone = async ({ companyId, connectionId, tool }) => {
    await db(companyId, [{ companyId: String(companyId), connectionId: String(connectionId), tool: String(tool) }, { $set: { gone: true } }], 'updateOne').catch(() => {});
};

module.exports = {
    ACCESS, PERMISSION, PERMISSIONS, STATUS, LIST_TIMEOUT_MS,
    keyOf, splitKey, liveDefinition, defaultPermission, listFor, listMine, toolFor, runnableOfView, viewOfRow, change, setPermissionOf, noteCalled, noteGone,
};
