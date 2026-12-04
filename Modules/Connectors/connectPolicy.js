const crypto = require('crypto');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { Notification_key: { CONNECTOR_CONNECT_REQUEST, CONNECTOR_CONNECT_DECIDED } } = require('../../Config/notificationKey');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { ACTIVE_SEAT } = require('../../Config/seatStatus');
const { ROLE_OWNER, ROLE_ADMIN, ROLE_MEMBER, ROLE_GUEST } = require('../../Config/roleTypes');
const logger = require('../../Config/loggerConfig');
const socketEmitter = require('../../event/socketEventEmitter');
const { recordAudit } = require('../Audit/recorder');

/* Who may connect an app (task 116): an admin sets Always allow, Needs approval or Block for the Owner, Member and
 * Guest roles and, apart, for one person. A person's own entry wins over their role's, which wins over the default.
 * Admins are never held to it, and only admins change it.
 *
 * Everything is kept in one document of the company's existing `settings` collection, as entries of its `settings`
 * array: a hosted cluster at its collection limit cannot create a new collection, and `settings` is in every
 * company already. */

const DOC = 'connector_connect_policy';
const KIND = Object.freeze({ POLICY: 'policy', REQUEST: 'request' });
const SETTING = Object.freeze({ ALLOW: 'allow', APPROVAL: 'approval', BLOCK: 'block' });
const SETTINGS = Object.freeze(Object.values(SETTING));
const ROLES = Object.freeze([ROLE_MEMBER, ROLE_GUEST]);
const alwaysMay = (role) => role === ROLE_OWNER || role === ROLE_ADMIN;
const SOURCE = Object.freeze({ ADMIN: 'admin', PERSON: 'person', ROLE: 'role', DEFAULT: 'default' });
const REQUEST = Object.freeze({ PENDING: 'pending', APPROVED: 'approved', DECLINED: 'declined' });
const REFUSAL = Object.freeze({ BLOCKED: 'role_blocked', APPROVAL: 'approval_needed' });
const NOTICE_SCOPE = 'connectors';
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const REQUEST_ID = /^[a-f0-9]{24}$/;

class PolicyError extends Error {
    constructor(status, message, code) { super(message); this.name = 'PolicyError'; this.status = status; this.code = code; }
}

const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);
const settingsDoc = (companyId, data, method) => MongoDbCrudOpration(String(companyId), { type: SCHEMA_TYPE.SETTINGS, data }, method);
const seats = (companyId, filter) => MongoDbCrudOpration(String(companyId), { type: SCHEMA_TYPE.COMPANY_USERS, data: [{ ...filter, ...ACTIVE_SEAT }, { userId: 1, roleType: 1, userEmail: 1 }] }, 'find');
const emailOf = async ({ companyId, userId }) => String((((await seats(companyId, { userId: String(userId) })) || [])[0] || {}).userEmail || '');
const roleTypeOf = (companyId, userId) => require('../../Config/permissionGuard').getRoleType(companyId, userId);

const entriesOf = async (companyId) => {
    const doc = plain(await settingsDoc(companyId, [{ name: DOC }], 'findOne'));
    return Array.isArray(doc && doc.settings) ? doc.settings.map(plain).filter((entry) => entry && typeof entry === 'object') : [];
};

const ensureDoc = (companyId) => settingsDoc(companyId, [{ name: DOC }, { $setOnInsert: { name: DOC, settings: [] } }, { upsert: true }], 'updateOne');

/* Takes out the entries `match` names and, when `entry` is given, puts it in their place. */
const replace = async (companyId, match, entry) => {
    await ensureDoc(companyId);
    await settingsDoc(companyId, [{ name: DOC }, { $pull: { settings: match } }], 'updateOne');
    if (entry) await settingsDoc(companyId, [{ name: DOC }, { $push: { settings: entry } }], 'updateOne');
};

const policiesOf = (entries, provider) => entries.filter((e) => e.kind === KIND.POLICY && (provider === undefined || e.provider === String(provider)));
const requestOf = (entries, userId, provider) => entries.find((e) => e.kind === KIND.REQUEST && e.userId === String(userId) && e.provider === String(provider)) || null;

/* Not an app: who may add a custom app (a workspace's own MCP server) at all. With nothing set, adding one waits for an
 * admin's approval. */
const ADD_CUSTOM = 'add_custom_apps';

// A custom app is approved once, when it is added, so connecting one asks again only where an admin set that.
const defaultFor = (provider) => (provider === ADD_CUSTOM ? SETTING.APPROVAL : SETTING.ALLOW);

const settingIn = (entries, { userId, provider, role }) => {
    if (alwaysMay(role)) return { setting: SETTING.ALLOW, source: SOURCE.ADMIN, roleType: role };
    const rows = policiesOf(entries, provider);
    const own = rows.find((row) => row.userId && row.userId === String(userId));
    if (own) return { setting: own.setting, source: SOURCE.PERSON, roleType: role };
    const byRole = rows.find((row) => !row.userId && row.roleType === role);
    if (byRole) return { setting: byRole.setting, source: SOURCE.ROLE, roleType: role };
    return { setting: defaultFor(provider), source: SOURCE.DEFAULT, roleType: role };
};

/* The setting that applies to one person for one app, and where it came from. */
const settingFor = async ({ companyId, userId, provider, roleType }) => {
    const role = roleType === undefined ? await roleTypeOf(companyId, userId) : roleType;
    return settingIn(alwaysMay(role) ? [] : await entriesOf(companyId), { userId, provider, role });
};

// Someone who may not add custom apps has no part in them: none is theirs to see, connect or use.
const noCustomApps = async (companyId, userId, role) => !alwaysMay(role)
    && (await settingFor({ companyId, userId, provider: ADD_CUSTOM, roleType: role })).setting === SETTING.BLOCK;

/* What the person's own screen shows for each app: may connect, must ask (and whether they did), or blocked. An
 * approval is kept for good (decision 3), and Block wins while it is set. */
const stateFor = async ({ companyId, userId, provider }) => {
    const role = await roleTypeOf(companyId, userId);
    if (require('./customServers').isCustomId(provider) && await noCustomApps(companyId, userId, role)) return { setting: SETTING.BLOCK, may: false };
    const entries = alwaysMay(role) ? [] : await entriesOf(companyId);
    const { setting } = settingIn(entries, { userId, provider, role });
    if (setting === SETTING.BLOCK) return { setting, may: false };
    if (setting === SETTING.ALLOW) return { setting, may: true };
    const held = requestOf(entries, userId, provider);
    return { setting, may: Boolean(held && held.status === REQUEST.APPROVED), request: held ? held.status : '' };
};

/* '' when the person may connect and use the app now; otherwise why not. */
const refusalFor = async ({ companyId, userId, provider }) => {
    const state = await stateFor({ companyId, userId, provider });
    if (state.setting === SETTING.BLOCK) return REFUSAL.BLOCKED;
    return state.may ? '' : REFUSAL.APPROVAL;
};

const requestEntry = (userId, provider, status, extra = {}) => ({
    kind: KIND.REQUEST, id: crypto.randomBytes(12).toString('hex'), userId: String(userId), provider: String(provider), status, requestedAt: new Date(), ...extra,
});

// Approving a member's own custom app approves them to connect it, so they are asked about it once, not twice.
const approveFor = async ({ companyId, userId, provider, decidedBy }) => {
    await replace(companyId, { kind: KIND.REQUEST, userId: String(userId), provider: String(provider) },
        requestEntry(userId, provider, REQUEST.APPROVED, { decidedBy: String(decidedBy), decidedAt: new Date() }));
};

// Recorded on every connection made while it was allowed, so a later Needs approval keeps the person (decision 3).
const noteConnected = async ({ companyId, userId, provider }) => {
    try {
        const held = requestOf(await entriesOf(companyId), userId, provider);
        if (held && held.status === REQUEST.APPROVED) return;
        await replace(companyId, { kind: KIND.REQUEST, userId: String(userId), provider: String(provider) },
            requestEntry(userId, provider, REQUEST.APPROVED, { decidedBy: 'connected', decidedAt: new Date() }));
    } catch (e) {
        logger.warn(`a connection to ${provider} was not recorded as approved: ${(e && e.name) || 'Error'}`);
    }
};

const audit = (companyId, actor, action, provider, meta) => recordAudit(String(companyId), {
    actorId: String(actor.id), ...(actor.ip ? { ip: String(actor.ip) } : {}),
    action, entityType: 'connector', entityId: String(provider), entityName: String(provider), meta,
});

const announce = (companyId, change) => socketEmitter.emit('update', {
    type: 'update', module: 'connector', companyId: String(companyId), data: { change }, updatedFields: { change }, actor: { kind: 'human' }, depth: 1,
});

const notice = async (companyId, recipients, fields) => {
    if (!recipients.length) return;
    try {
        const { sendNotice } = require('../Inbox/helpers/workspaceNotice');
        await sendNotice(String(companyId), recipients, { type: NOTICE_SCOPE, scope: NOTICE_SCOPE, ...fields });
    } catch (e) {
        logger.warn(`a connector request notice was not sent: ${(e && e.name) || 'Error'}`);
    }
};

const deciderIds = async (companyId) => [...new Set(((await seats(companyId, { roleType: { $in: [ROLE_OWNER, ROLE_ADMIN] } })) || []).map((row) => String(row.userId)).filter(Boolean))];

const settingOrRefuse = (setting) => {
    if (setting === null) return null;
    if (!SETTINGS.includes(setting)) throw new PolicyError(400, `A setting is one of ${SETTINGS.join(', ')}.`, 'bad_setting');
    return setting;
};

/* Blocking someone from custom apps also ends the connections they already hold to them. One that cannot be ended
 * is logged and left: every use of it is refused anyway. */
const endCustomConnections = async (companyId, actor) => {
    const connection = require('./connection');
    const held = ((await MongoDbCrudOpration(String(companyId), {
        type: SCHEMA_TYPE.CONNECTOR_CONNECTIONS, data: [{ provider: { $regex: '^custom_' }, deletedStatusKey: { $ne: 1 } }],
    }, 'find')) || []).map(plain);
    for (const row of held) {
        try {
            const userId = String(row.userId);
            // eslint-disable-next-line no-await-in-loop
            if (!(await noCustomApps(companyId, userId, await roleTypeOf(companyId, userId)))) continue;
            // eslint-disable-next-line no-await-in-loop
            await connection.disconnect({ companyId: String(companyId), userId, provider: row.provider, connectionId: String(row._id), actor, by: connection.BY.ADMIN });
        } catch (e) {
            logger.warn(`a blocked person's connection to ${row.provider} was not ended: ${(e && e.name) || 'Error'}`);
        }
    }
};

/* Every app the workspace offers, with each role's setting. */
const list = async ({ companyId, apps }) => {
    const all = policiesOf(await entriesOf(companyId));
    return apps.map((app) => ({
        ...app,
        default: defaultFor(app.provider),
        roles: Object.fromEntries(ROLES.map((role) => {
            const row = all.find((r) => r.provider === app.provider && !r.userId && r.roleType === role);
            return [role, row ? row.setting : null];
        })),
        people: all.filter((r) => r.provider === app.provider && r.userId).length,
    }));
};

const setRole = async ({ companyId, provider, roleType, setting, actor }) => {
    if (!ROLES.includes(roleType)) throw new PolicyError(400, 'A role is Member or Guest.', 'bad_role');
    const value = settingOrRefuse(setting);
    await replace(companyId, { kind: KIND.POLICY, provider: String(provider), roleType },
        value === null ? null : { kind: KIND.POLICY, provider: String(provider), roleType, setting: value, setBy: String(actor.id), setAt: new Date() });
    audit(companyId, actor, 'connector.role_policy_changed', provider, { roleType, setting: value });
    if (provider === ADD_CUSTOM) await endCustomConnections(companyId, actor);
    announce(companyId, 'role_policy_changed');
    return { provider, roleType, setting: value };
};

/* Every member with a seat, each with their own setting, the one that applies, and where they stand. */
const people = async ({ companyId, provider }) => {
    const members = ((await seats(companyId, {})) || []).map(plain).filter((row) => row.userId);
    const entries = await entriesOf(companyId);
    const connected = new Set(((await MongoDbCrudOpration(String(companyId), {
        type: SCHEMA_TYPE.CONNECTOR_CONNECTIONS, data: [{ provider: String(provider), deletedStatusKey: { $ne: 1 }, status: { $ne: 'pending' } }, { userId: 1 }],
    }, 'find')) || []).map((row) => String(row.userId)));
    return Promise.all(members.map(async (member) => {
        const userId = String(member.userId);
        const own = policiesOf(entries, provider).find((row) => row.userId === userId);
        const applies = settingIn(alwaysMay(member.roleType) ? [] : entries, { userId, provider, role: member.roleType });
        const request = requestOf(entries, userId, provider);
        return {
            userId, email: String(member.userEmail || ''), roleType: member.roleType, locked: alwaysMay(member.roleType),
            own: own ? own.setting : null, applies: applies.setting, source: applies.source,
            connected: connected.has(userId), request: request ? request.status : '', requestId: request ? request.id : '',
        };
    }));
};

const setPerson = async ({ companyId, provider, userId, setting, actor }) => {
    if (!OBJECT_ID.test(String(userId || ''))) throw new PolicyError(404, 'There is no such member.', 'unknown_member');
    const role = await roleTypeOf(companyId, userId);
    if (role === null || role === undefined) throw new PolicyError(404, 'There is no such member.', 'unknown_member');
    if (alwaysMay(role)) throw new PolicyError(409, 'An owner or admin may always connect, so they have no setting of their own.', 'admin_locked');
    const value = settingOrRefuse(setting);
    await replace(companyId, { kind: KIND.POLICY, provider: String(provider), userId: String(userId) },
        value === null ? null : { kind: KIND.POLICY, provider: String(provider), userId: String(userId), setting: value, setBy: String(actor.id), setAt: new Date() });
    audit(companyId, actor, 'connector.person_policy_changed', provider, { userId: String(userId), setting: value });
    if (provider === ADD_CUSTOM) await endCustomConnections(companyId, actor);
    announce(companyId, 'role_policy_changed');
    const applies = await settingFor({ companyId, userId, provider, roleType: role });
    return { provider, userId: String(userId), own: value, applies: applies.setting, source: applies.source };
};

/* A person whose setting is Needs approval asks once; asking again while it waits changes nothing. */
const request = async ({ companyId, userId, provider, name, actor }) => {
    const state = await stateFor({ companyId, userId, provider });
    if (state.setting === SETTING.BLOCK) throw new PolicyError(403, 'Your role is not allowed to connect this app.', REFUSAL.BLOCKED);
    if (state.may) return { provider, request: REQUEST.APPROVED };
    if (state.setting !== SETTING.APPROVAL) return { provider, request: '' };
    if (state.request === REQUEST.PENDING) return { provider, request: REQUEST.PENDING };
    const entry = requestEntry(userId, provider, REQUEST.PENDING);
    await replace(companyId, { kind: KIND.REQUEST, userId: String(userId), provider: String(provider) }, entry);
    audit(companyId, actor, 'connector.connect_requested', provider, { userId: String(userId) });
    const server = require('./customServers').isCustomId(provider) ? await require('./customServers').definitionFor(companyId, provider) : null;
    const url = (server && server.mcp && server.mcp.url) || '';
    await notice(companyId, await deciderIds(companyId), {
        key: CONNECTOR_CONNECT_REQUEST, label: 'connector connect request', from: String(userId),
        message: `A member asks to connect ${name}. Approve or decline it in Connectors › Workspace.`,
        changeData: { provider: String(provider), name: String(name), userId: String(userId), requestId: entry.id, email: await emailOf({ companyId, userId }), ...(url ? { url } : {}) },
    });
    announce(companyId, 'connect_requested');
    return { provider, request: REQUEST.PENDING };
};

const waiting = async ({ companyId }) => (await entriesOf(companyId))
    .filter((e) => e.kind === KIND.REQUEST && e.status === REQUEST.PENDING)
    .map((e) => ({ id: e.id, userId: e.userId, provider: e.provider, requestedAt: e.requestedAt || null }));

/* Only a request still waiting is decided, in one update, so two admins answering at once decide it once. */
const decide = async ({ companyId, id, decision, nameOf, actor }) => {
    if (!['approve', 'decline'].includes(decision)) throw new PolicyError(400, 'A decision is approve or decline.', 'bad_decision');
    if (!REQUEST_ID.test(String(id || ''))) throw new PolicyError(404, 'There is no such request.', 'unknown_request');
    const status = decision === 'approve' ? REQUEST.APPROVED : REQUEST.DECLINED;
    const out = await settingsDoc(companyId, [
        { name: DOC, settings: { $elemMatch: { kind: KIND.REQUEST, id: String(id), status: REQUEST.PENDING } } },
        { $set: { 'settings.$[r].status': status, 'settings.$[r].decidedBy': String(actor.id), 'settings.$[r].decidedAt': new Date() } },
        { arrayFilters: [{ 'r.kind': KIND.REQUEST, 'r.id': String(id), 'r.status': REQUEST.PENDING }] },
    ], 'updateOne');
    if (!out || !(out.matchedCount || out.modifiedCount)) throw new PolicyError(409, 'This request was already decided or is gone.', 'request_decided');
    const row = (await entriesOf(companyId)).find((e) => e.kind === KIND.REQUEST && e.id === String(id));
    audit(companyId, actor, `connector.connect_${status}`, row.provider, { userId: row.userId });
    await require('../Inbox/helpers/workspaceNotice').clearAnswered(companyId, {
        key: CONNECTOR_CONNECT_REQUEST, match: { 'changeData.userId': String(row.userId), 'changeData.provider': String(row.provider) }, answeredBy: actor.id, label: 'connector connect request',
    });
    const name = await nameOf(row.provider);
    await notice(companyId, [row.userId], {
        key: CONNECTOR_CONNECT_DECIDED, label: 'connector connect decided', from: String(actor.id),
        message: status === REQUEST.APPROVED ? `An admin approved your request: you can connect ${name} now.` : `An admin declined your request to connect ${name}.`,
        changeData: { provider: row.provider, name, status },
    });
    announce(companyId, 'connect_decided');
    return { id: String(id), provider: row.provider, userId: row.userId, status };
};

module.exports = {
    DOC, KIND, SETTING, SETTINGS, ROLES, SOURCE, REQUEST, REFUSAL, ADD_CUSTOM, PolicyError,
    defaultFor, settingFor, refusalFor, stateFor, approveFor, noteConnected, list, setRole, people, setPerson, request, waiting, decide, emailOf,
};
