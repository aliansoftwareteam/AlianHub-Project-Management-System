const { recordAudit } = require('../Audit/recorder');
const connection = require('./connection');
const connectionTools = require('./connectionTools');
const chatGrants = require('./chatGrants');
const tools = require('./tools');
const registry = require('./registry');

const { PERMISSION, PERMISSIONS, STATUS, defaultPermission } = connectionTools;
const VIA_CHAT = 'chat';
const MAX_AT_ONCE = 200;
const DECISION = Object.freeze({ RUN: 'run', APPROVAL: 'approval', BLOCKED: 'blocked' });

const refused = (status, message, code) => new connection.ConnectionError(status, message, code);

const catalogToolsOf = (provider) => tools.all().filter((tool) => tool.provider === provider && !tool.custom);

/* A REST app's tool keeps its owner's choice on the connection; a live MCP tool keeps it on its own row. */
const permissionOf = (tool, held) => {
    if (tool.live) return PERMISSIONS.includes(tool.permission) ? tool.permission : defaultPermission(tool.kind);
    // A custom app's tools all run through the same generic tool, so each is told apart by its own key.
    const key = tool.permissionKey || tool.key;
    const chosen = ((held && held.toolPermissions) || []).find((entry) => entry && entry.key === key);
    return chosen && PERMISSIONS.includes(chosen.permission) ? chosen.permission : defaultPermission(tool.kind);
};

/* "Allow for this chat" chosen by its owner lets one Ask thread use a tool whatever its saved level, Blocked included;
 * every other chat, agent run and MCP client still meets that level. */
const grantedInChat = ({ companyId, userId, tool, connectionId, via, threadId }) => (via === VIA_CHAT && threadId
    ? chatGrants.granted({ companyId, userId, threadId, key: tool.permissionKey || tool.key, connectionId })
    : false);

/* The one place a tool's level becomes what a call may do. */
const decide = async ({ companyId, userId, tool, connection: held, via, threadId }) => {
    const permission = permissionOf(tool, held);
    if (permission === PERMISSION.ALLOW) return DECISION.RUN;
    if (await grantedInChat({ companyId, userId, tool, connectionId: held.connectionId, via, threadId })) return DECISION.RUN;
    return permission === PERMISSION.BLOCKED ? DECISION.BLOCKED : DECISION.APPROVAL;
};

const catalogView = (tool, row) => ({
    key: tool.key,
    tool: tool.key,
    live: false,
    label: tool.label,
    description: tool.input.description,
    usable: true,
    access: tool.kind,
    permission: permissionOf(tool, row),
    changed: false,
    gone: false,
    on: tools.isOn(tool),
});

const isCustom = (provider) => require('./customServers').isCustomId(provider);

const customToolsOf = async (companyId, provider) => {
    const entry = (await require('./customReview').offeredTools(companyId)).find((found) => found.definition.id === provider);
    return ((entry && entry.tools) || []).map((held) => ({
        key: `${provider}.${held.tool}`, kind: held.access, label: held.label, description: held.description,
    }));
};

const customView = (tool, row) => ({
    key: tool.key,
    tool: tool.label,
    live: false,
    outside: { description: tool.description },
    usable: true,
    access: tool.kind,
    permission: permissionOf(tool, row),
    changed: false,
    gone: false,
});

const listFor = async ({ companyId, userId, row, reuse = false }) => {
    if (isCustom(row.provider)) {
        const held = await customToolsOf(companyId, row.provider);
        return { provider: row.provider, connectionId: String(row._id), status: STATUS.OK, tools: held.map((tool) => customView(tool, row)) };
    }
    const catalog = catalogToolsOf(row.provider);
    if (!catalog.length && connectionTools.liveDefinition(row.provider)) return connectionTools.listFor({ companyId, userId, provider: row.provider, reuse });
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
const changeCustom = async ({ companyId, row, key, fields, actor }) => {
    const tool = (await customToolsOf(companyId, row.provider)).find((held) => held.key === key);
    if (!tool) return null;
    if (fields.permission === undefined) return customView(tool, row);
    const saved = await connection.setToolPermission({
        companyId, row, key, permission: fields.permission, isDefault: fields.permission === defaultPermission(tool.kind), actor,
    });
    return customView(tool, saved);
};

// The tool as it stands on this connection, with no change made.
const viewOnly = async ({ companyId, row, key }) => {
    const catalogTool = catalogToolsOf(row.provider).find((t) => t.key === key);
    if (catalogTool) return catalogView(catalogTool, row);
    if (isCustom(row.provider)) {
        const tool = (await customToolsOf(companyId, row.provider)).find((held) => held.key === key);
        return tool ? customView(tool, row) : null;
    }
    const { provider, tool } = connectionTools.splitKey(key);
    if (provider !== row.provider || !connectionTools.liveDefinition(provider)) return null;
    return connectionTools.viewOfRow(companyId, String(row._id), tool);
};

/* "Allow for this chat" chosen in a chat allows that chat alone: the saved level, Blocked included, stays for every other. */
const allowInChat = async ({ companyId, row, key, threadId, actor }) => {
    const view = await viewOnly({ companyId, row, key });
    if (!view) throw refused(404, 'This connection has no such tool.', 'unknown_tool');
    await chatGrants.grant({ companyId, userId: row.userId, threadId, key, connectionId: String(row._id) });
    recordAudit(String(companyId), {
        actorId: String(actor.id), ...(actor.ip ? { ip: String(actor.ip) } : {}),
        action: 'connector.tool_allowed_in_chat', entityType: 'connector', entityId: row.provider, entityName: (registry.get(row.provider) || {}).name || row.provider,
        meta: { userId: String(row.userId), connectionId: String(row._id), tool: String(key), threadId: String(threadId) },
    });
    return { ...view, allowedInChat: true };
};

const change = async ({ companyId, row, key, body, actor }) => {
    const { threadId, ...fields } = fieldsOf(body);
    if (threadId && !(await chatGrants.owns({ companyId, userId: row.userId, threadId }))) throw refused(404, 'There is no such chat.', 'thread_not_found');
    if (threadId) return allowInChat({ companyId, row, key, threadId, actor });
    const catalogTool = catalogToolsOf(row.provider).find((t) => t.key === key);
    const custom = isCustom(row.provider);
    let view;
    if (custom) view = await changeCustom({ companyId, row, key, fields, actor });
    else view = catalogTool ? await changeCatalog({ companyId, row, tool: catalogTool, fields, actor }) : await changeLive({ companyId, row, key, fields });
    if (!view) throw refused(404, 'This connection has no such tool.', 'unknown_tool');
    if (fields.permission !== undefined) await chatGrants.endFor({ companyId, userId: row.userId, key });
    // A catalog or custom tool's level is audited where it is saved, on the connection.
    if (!catalogTool && !custom) {
        recordAudit(String(companyId), {
            actorId: String(actor.id), ...(actor.ip ? { ip: String(actor.ip) } : {}),
            action: 'connector.tool_permission_changed', entityType: 'connector', entityId: row.provider, entityName: (registry.get(row.provider) || {}).name || row.provider,
            meta: { userId: String(row.userId), connectionId: String(row._id), tool: String(key), ...fields },
        });
        await connection.announce(companyId, row.userId, row.provider, 'tools_changed');
    }
    return view;
};

// A live app's tools each have their own row, so a whole group is saved in one write, with one audit entry.
const changeManyLive = async ({ companyId, row, keys, permission, actor }) => {
    const { permission: level } = fieldsOf({ permission });
    if (level === undefined) throw refused(400, `A permission is one of ${PERMISSIONS.join(', ')}.`, 'bad_permission');
    const tools = keys.map((key) => connectionTools.splitKey(key));
    if (tools.some((tool) => tool.provider !== row.provider)) throw refused(404, 'This connection has no such tool.', 'unknown_tool');
    const views = await connectionTools.setPermissionOf({ companyId, connectionId: String(row._id), tools: tools.map((tool) => tool.tool), permission: level });
    if (views.length !== tools.length) throw refused(404, 'This connection has no such tool.', 'unknown_tool');
    await chatGrants.endForMany({ companyId, userId: row.userId, keys });
    recordAudit(String(companyId), {
        actorId: String(actor.id), ...(actor.ip ? { ip: String(actor.ip) } : {}),
        action: 'connector.tool_permission_changed', entityType: 'connector', entityId: row.provider, entityName: (registry.get(row.provider) || {}).name || row.provider,
        meta: { userId: String(row.userId), connectionId: String(row._id), tools: keys.map((key) => connectionTools.splitKey(key).tool), permission: level },
    });
    await connection.announce(companyId, row.userId, row.provider, 'tools_changed');
    return views;
};

// A REST or custom app keeps every choice on the connection row, so a whole group is one write to it.
const changeManyHeld = async ({ companyId, row, keys, permission, actor }) => {
    const { permission: level } = fieldsOf({ permission });
    const custom = isCustom(row.provider);
    const offered = custom ? await customToolsOf(companyId, row.provider) : catalogToolsOf(row.provider);
    const picked = keys.map((key) => offered.find((tool) => tool.key === key));
    if (picked.some((tool) => !tool)) throw refused(404, 'This connection has no such tool.', 'unknown_tool');
    const choices = picked.map((tool) => ({ key: tool.key, permission: level, isDefault: level === defaultPermission(tool.kind) }));
    const saved = await connection.setToolPermissions({ companyId, row, choices, actor });
    await chatGrants.endForMany({ companyId, userId: row.userId, keys });
    return picked.map((tool) => (custom ? customView(tool, saved) : catalogView(tool, saved)));
};

const changeMany = async ({ companyId, row, body, actor }) => {
    const { keys, permission } = body && typeof body === 'object' ? body : {};
    if (!Array.isArray(keys) || !keys.length || keys.length > MAX_AT_ONCE || !keys.every((key) => typeof key === 'string')) {
        throw refused(400, `Name between 1 and ${MAX_AT_ONCE} tools.`, 'bad_keys');
    }
    const unique = [...new Set(keys)];
    if (!isCustom(row.provider) && !catalogToolsOf(row.provider).length && connectionTools.liveDefinition(row.provider)) {
        return { tools: await changeManyLive({ companyId, row, keys: unique, permission, actor }) };
    }
    return { tools: await changeManyHeld({ companyId, row, keys: unique, permission, actor }) };
};

module.exports = { changeMany, DECISION, permissionOf, decide, grantedInChat, catalogToolsOf, listFor, change };
