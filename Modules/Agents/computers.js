const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { dbCollections } = require('../../Config/collections');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { removeCache } = require('../../utils/commonFunctions');
const socketEmitter = require('../../event/socketEventEmitter');
const logger = require('../../Config/loggerConfig');

// Three missed signs of life: the app sends one every 30 s, so a computer shows as off within 2 minutes.
const ONLINE_MS = 90 * 1000;
const NAME_MAX = 80;
const RENAME_MAX = 60;
const VERSION_MAX = 40;
const INSTALL_ID = /^[A-Za-z0-9_-]{16,64}$/;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const COMPUTER = 'computer';

const REFUSAL = Object.freeze({
    INSTALL_ID: 'installId must be 16 to 64 letters, digits, - or _.',
    NOT_FOUND: 'Computer not found.',
    REMOVED: 'This computer was removed from AlianHub. Sign in again to add it back.',
    NAME: `name must be 1 to ${RENAME_MAX} characters.`,
});

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const isDuplicateKey = (e) => Boolean(e && (e.code === 11000 || /duplicate key/i.test(e.message || '')));
const textOf = (value, max) => String(value == null ? '' : value).replace(/\p{Cc}/gu, ' ').trim().slice(0, max);

const query = (companyId, data, method) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_COMPUTERS, data }, method);

const tell = (companyId, row) => {
    socketEmitter.emit('update', {
        type: 'update', module: 'agent', companyId: String(companyId),
        data: { kind: COMPUTER, userId: String(row.ownerId), computerId: String(row._id) },
        updatedFields: { kind: COMPUTER }, actor: { kind: 'person' }, depth: 1,
    });
};

const viewOf = (row, now) => {
    const seen = row.lastSeenAt ? new Date(row.lastSeenAt).getTime() : 0;
    return {
        _id: String(row._id), name: row.name, appVersion: row.appVersion || '',
        lastSeenAt: row.lastSeenAt || null, online: Boolean(seen) && now.getTime() - seen <= ONLINE_MS,
        createdAt: row.createdAt || null,
    };
};

const ownRow = (companyId, ownerId, id) => (OBJECT_ID.test(String(id || '')) ? query(companyId, [{ _id: oid(id), ownerId: String(ownerId) }], 'findOne') : Promise.resolve(null));

/* The same installId comes back to the same record, so restarting the app never adds a second PC. */
const register = async (companyId, { ownerId, installId, name, appVersion, sessionId, now = new Date() }) => {
    if (!INSTALL_ID.test(String(installId || ''))) return { error: REFUSAL.INSTALL_ID, status: 400 };
    const owner = String(ownerId);
    const seen = { appVersion: textOf(appVersion, VERSION_MAX), sessionId: sessionId ? String(sessionId) : null, lastSeenAt: now };
    const existing = await query(companyId, [{ ownerId: owner, installId: String(installId) }], 'findOne');
    if (existing && existing.removedAt) return { error: REFUSAL.REMOVED, status: 410 };
    let row;
    if (existing) {
        row = await query(companyId, [{ _id: existing._id, removedAt: { $exists: false } }, { $set: seen }, { returnDocument: 'after' }], 'findOneAndUpdate');
        if (!row) return { error: REFUSAL.REMOVED, status: 410 };
    } else {
        try {
            row = await query(companyId, { ownerId: owner, installId: String(installId), name: textOf(name, NAME_MAX) || 'My computer', ...seen }, 'save');
        } catch (e) {
            if (!isDuplicateKey(e)) throw e;
            return register(companyId, { ownerId, installId, name, appVersion, sessionId, now });
        }
    }
    tell(companyId, row);
    return { computer: viewOf(row, now), created: !existing };
};

const list = async (companyId, { ownerId, now = new Date() }) => {
    const rows = await query(companyId, [{ ownerId: String(ownerId), removedAt: { $exists: false } }, {}, { sort: { createdAt: 1 } }], 'find');
    return (rows || []).map((row) => viewOf(row, now));
};

const alive = async (companyId, { ownerId, id, appVersion, sessionId, now = new Date() }) => {
    const row = await ownRow(companyId, ownerId, id);
    if (!row) return { error: REFUSAL.NOT_FOUND, status: 404 };
    if (row.removedAt) return { error: REFUSAL.REMOVED, status: 410 };
    const set = { lastSeenAt: now, ...(appVersion ? { appVersion: textOf(appVersion, VERSION_MAX) } : {}), ...(sessionId ? { sessionId: String(sessionId) } : {}) };
    const updated = await query(companyId, [{ _id: row._id, removedAt: { $exists: false } }, { $set: set }, { returnDocument: 'after' }], 'findOneAndUpdate');
    if (!updated) return { error: REFUSAL.REMOVED, status: 410 };
    await require('./computerRuns').stampAlive(companyId, updated._id, now);
    const wasOnline = viewOf(row, now).online;
    if (!wasOnline) tell(companyId, updated);
    return { computer: viewOf(updated, now) };
};

const rename = async (companyId, { ownerId, id, name, now = new Date() }) => {
    const wanted = typeof name === 'string' ? textOf(name, RENAME_MAX + 1) : '';
    if (!wanted || wanted.length > RENAME_MAX) return { error: REFUSAL.NAME, status: 400 };
    const row = await ownRow(companyId, ownerId, id);
    if (!row) return { error: REFUSAL.NOT_FOUND, status: 404 };
    if (row.removedAt) return { error: REFUSAL.REMOVED, status: 410 };
    const updated = await query(companyId, [{ _id: row._id, removedAt: { $exists: false } }, { $set: { name: wanted } }, { returnDocument: 'after' }], 'findOneAndUpdate');
    if (!updated) return { error: REFUSAL.REMOVED, status: 410 };
    tell(companyId, updated);
    return { computer: viewOf(updated, now) };
};

/* Deleting the session row and its cache entry makes the very next request made with it fail (Config/jwt.js
 * resolveAccessSession), instead of when the access token would have expired. */
const endSession = async (ownerId, sessionId) => {
    if (!OBJECT_ID.test(String(sessionId || ''))) return;
    await MongoDbCrudOpration(dbCollections.GLOBAL, { type: dbCollections.SESSIONS, data: [{ _id: oid(sessionId), userId: String(ownerId) }] }, 'deleteMany');
    removeCache(`session:${ownerId}:${sessionId}:`, true);
};

const REMOVED_OUTCOME = 'its computer was removed from AlianHub';

/* What a removed PC leaves behind: the job it works on, whose passes end with it, and a queued job no other PC may take
 * (a "Change it" job). Left open, they would keep their agent or team busy for good. */
const endJobsOf = async (companyId, computerId) => {
    const runs = require('./runs');
    const { RUNNING, QUEUED, STOPPED, SKIPPED } = runs.STATUS;
    const id = String(computerId);
    const left = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_RUNS,
        data: [{ runsOn: runs.RUNS_ON.COMPUTER, $or: [{ computerId: id, status: RUNNING }, { forComputerId: id, status: QUEUED }] }, '_id status'],
    }, 'find');
    const ended = { [STOPPED]: [], [SKIPPED]: [] };
    for (const row of left || []) {
        const status = row.status === RUNNING ? STOPPED : SKIPPED;
        // eslint-disable-next-line no-await-in-loop
        const run = await runs.finish(companyId, row._id, { status, outcome: REMOVED_OUTCOME, onlyIf: row.status });
        if (run) ended[status].push(String(row._id));
    }
    return { stoppedRunIds: ended[STOPPED], skippedRunIds: ended[SKIPPED] };
};

/* `caller` is { uid, privileged }: the owner removes their own PC, a workspace owner or admin anyone's. Someone
 * else's PC answers as not found, so a member learns nothing about another's computers. */
const remove = async (companyId, { id, caller, now = new Date() }) => {
    if (!OBJECT_ID.test(String(id || ''))) return { error: REFUSAL.NOT_FOUND, status: 404 };
    const row = await query(companyId, [{ _id: oid(id) }], 'findOne');
    if (!row || row.removedAt) return { error: REFUSAL.NOT_FOUND, status: 404 };
    if (String(row.ownerId) !== String(caller.uid) && !caller.privileged) return { error: REFUSAL.NOT_FOUND, status: 404 };
    const removed = await query(companyId, [{ _id: row._id, removedAt: { $exists: false } }, { $set: { removedAt: now, removedBy: String(caller.uid) } }, { returnDocument: 'after' }], 'findOneAndUpdate');
    if (!removed) return { error: REFUSAL.NOT_FOUND, status: 404 };
    await endSession(row.ownerId, row.sessionId).catch((e) => logger.error(`[agent-computers] ${row._id}: the session was not ended: ${e.message}`));
    tell(companyId, removed);
    const computerRuns = require('./computerRuns');
    computerRuns.tellOwner(companyId, removed.ownerId, computerRuns.NOTE.REMOVED, { computerId: String(removed._id) });
    const ended = await endJobsOf(companyId, removed._id).catch((e) => {
        logger.error(`[agent-computers] ${removed._id}: its jobs were not ended: ${e.message}`);
        return { stoppedRunIds: [], skippedRunIds: [] };
    });
    return { computer: { _id: String(removed._id), removedAt: removed.removedAt }, ...ended };
};

module.exports = { REMOVED_OUTCOME, ONLINE_MS, COMPUTER, REFUSAL, RENAME_MAX, register, list, alive, rename, remove, viewOf };
