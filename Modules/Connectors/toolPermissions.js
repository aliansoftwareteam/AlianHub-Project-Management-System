const { recordAudit } = require('../Audit/recorder');
const connection = require('./connection');
const connectionTools = require('./connectionTools');
const chatGrants = require('./chatGrants');
const tools = require('./tools');
const registry = require('./registry');

const { PERMISSION, PERMISSIONS, STATUS, defaultPermission } = connectionTools;
const VIA_CHAT = 'chat';
const DECISION = Object.freeze({ RUN: 'run', APPROVAL: 'approval', BLOCKED: 'blocked' });

const refused = (status, message, code) => new connection.ConnectionError(status, message, code);

const catalogToolsOf = (provider) => tools.all().filter((tool) => tool.provider === provider && !tool.custom);

/* A REST app's tool keeps its owner's choice on the connection; a live MCP tool keeps it on its own row. */
const permissionOf = (tool, held) => {
    if (tool.live) return PERMISSIONS.includes(tool.permission) ? tool.permission : defaultPermission(tool.kind);
    const chosen = ((held && held.toolPermissions) || []).find((entry) => entry && entry.key === tool.key);
    return chosen && PERMISSIONS.includes(chosen.permission) ? chosen.permission : defaultPermission(tool.kind);
};

/* The one place a tool's level becomes what a call may do. An agent run and an MCP client have no chat, so "Allow for
 * this chat" asks there every time; in Ask it runs once the owner approved it in the same thread. */
const decide = async ({ companyId, userId, tool, connection: held, via, threadId }) => {
    const permission = permissionOf(tool, held);
    if (permission === PERMISSION.BLOCKED) return DECISION.BLOCKED;
    if (permission === PERMISSION.ALLOW) return DECISION.RUN;
    if (permission === PERMISSION.CHAT && via === VIA_CHAT && threadId) {
        const ok = await chatGrants.granted({ companyId, userId, threadId, key: tool.key, connectionId: held.connectionId });
        if (ok) return DECISION.RUN;
    }
    return DECISION.APPROVAL;
};

const catalogView = (tool, row) => ({
    key: tool.key,
    tool: tool.key,
    live: false,
    label: tool.label,
    usable: true,
    access: tool.kind,
    permission: permissionOf(tool, row),
    changed: false,
    gone: false,
    on: tools.isOn(tool),
});

const listFor = async ({ companyId, userId, row }) => {
    const catalog = catalogToolsOf(row.provider);
    if (!catalog.length && connectionTools.liveDefinition(row.provider)) return connectionTools.listFor({ companyId, userId, provider: row.provider });
    return { provider: row.provider, connectionId: String(row._id), status: STATUS.OK, tools: catalog.map((tool) => catalogView(tool, row)) };
};

const fieldsOf = (body) => {
    const given = body && typeof body === 'object' ? body : {};
    const fields = {};
    if (given.permission !== undefined) {
        if (!PERMISSIONS.includes(given.permission)) throw refused(400, `A permission is one of ${PERMISSIONS.join(', ')}.`, 'bad_permission');
        fields.permission = given.permission;
    }
    if (given.threadId !== undefined) {
        if (given.permission !== PERMISSION.CHAT || !chatGrants.OBJECT_ID.test(String(given.threadId))) {
            throw refused(400, 'A chat is named only with permission "chat" and the id of that chat.', 'bad_thread');
        }
        fields.threadId = String(given.threadId);
    }
    if (given.lookedAt !== undefined) {
        if (given.lookedAt !== true) throw refused(400, 'Looking at a tool again is said with lookedAt: true.', 'bad_looked_at');
        fields.lookedAt = true;
    }
    if (!Object.keys(fields).length) throw refused(400, 'Nothing to change was given.', 'nothing_to_change');
    return fields;
};

const changeLive = async ({ companyId, row, key, fields }) => {
    const { provider, tool } = connectionTools.splitKey(key);
    if (provider !== row.provider || !connectionTools.liveDefinition(provider)) return null;
    return connectionTools.change({ companyId, connectionId: String(row._id), tool, fields });
};

const changeCatalog = async ({ companyId, row, tool, fields, actor }) => {
    if (fields.permission === undefined) return catalogView(tool, row);
    const saved = await connection.setToolPermission({
        companyId, row, key: tool.key, permission: fields.permission, isDefault: fields.permission === defaultPermission(tool.kind), actor,
    });
    return catalogView(tool, saved);
};

/* Only the owner of `row` reaches here; the route checked it. */
const change = async ({ companyId, row, key, body, actor }) => {
    const { threadId, ...fields } = fieldsOf(body);
    if (threadId && !(await chatGrants.owns({ companyId, userId: row.userId, threadId }))) throw refused(404, 'There is no such chat.', 'thread_not_found');
    const catalogTool = catalogToolsOf(row.provider).find((t) => t.key === key);
    const view = catalogTool ? await changeCatalog({ companyId, row, tool: catalogTool, fields, actor }) : await changeLive({ companyId, row, key, fields });
    if (!view) throw refused(404, 'This connection has no such tool.', 'unknown_tool');
    if (fields.permission !== undefined) await chatGrants.endFor({ companyId, userId: row.userId, key });
    // Choosing "Allow for this chat" in a chat is that chat's approval, so the tool runs there without a card.
    if (threadId) await chatGrants.grant({ companyId, userId: row.userId, threadId, key, connectionId: String(row._id) });
    if (!catalogTool) {
        recordAudit(String(companyId), {
            actorId: String(actor.id), ...(actor.ip ? { ip: String(actor.ip) } : {}),
            action: 'connector.tool_permission_changed', entityType: 'connector', entityId: row.provider, entityName: (registry.get(row.provider) || {}).name || row.provider,
            meta: { userId: String(row.userId), connectionId: String(row._id), tool: String(key), ...fields },
        });
        connection.announce(companyId, row.userId, row.provider, 'tools_changed');
    }
    return view;
};

module.exports = { DECISION, permissionOf, decide, catalogToolsOf, listFor, change };
