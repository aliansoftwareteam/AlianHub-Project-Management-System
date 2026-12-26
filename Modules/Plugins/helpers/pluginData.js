const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const socketEmitter = require('../../../event/socketEventEmitter');

const SCOPES = Object.freeze(['company', 'user']);
const KEY = /^[A-Za-z0-9._:-]{1,200}$/;
const PREFIX = /^[A-Za-z0-9._:-]{0,200}$/;
const LIST_LIMIT = 1000;
const DEFAULT_MAX_KEYS = 1000;
const DEFAULT_MAX_VALUE_BYTES = 1024 * 1024;

const positiveInt = (value, fallback) => {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : fallback;
};

const limits = () => ({
    maxKeys: positiveInt(process.env.PLUGIN_DATA_MAX_KEYS, DEFAULT_MAX_KEYS),
    maxValueBytes: positiveInt(process.env.PLUGIN_DATA_MAX_VALUE_BYTES, DEFAULT_MAX_VALUE_BYTES),
});

const dataError = (code, message, statusCode) => Object.assign(new Error(message), { code, statusCode });
const invalid = (message) => dataError('invalid_request', message, 400);

const run = (companyId, data, method) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PLUGIN_DATA, data }, method);

function areaOf({ pluginId, scope, uid }) {
    const area = scope === undefined || scope === null || scope === '' ? 'company' : scope;
    if (!SCOPES.includes(area)) throw invalid('scope must be "company" or "user".');
    if (area === 'user' && !uid) throw invalid('Personal data needs a signed-in person.');
    return { pluginId, scope: area, userId: area === 'user' ? String(uid) : '' };
}

function keyOf(key) {
    if (typeof key !== 'string' || !KEY.test(key)) throw invalid('key must be 1 to 200 letters, digits, dots, underscores, colons or hyphens.');
    return key;
}

/* Stored as JSON text, so a value can never carry a MongoDB operator or an awkward field name. */
function encode(value, maxValueBytes) {
    if (value === undefined) throw invalid('value is required.');
    let json;
    try {
        json = JSON.stringify(value);
    } catch {
        throw invalid('value must be JSON.');
    }
    if (json === undefined) throw invalid('value must be JSON.');
    const size = Buffer.byteLength(json, 'utf8');
    if (size > maxValueBytes) throw dataError('quota_exceeded', `A value may be at most ${maxValueBytes} bytes.`, 413);
    return { json, size };
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* Only company data is broadcast: a personal key could say something about the person. */
function announce(companyId, area, key) {
    if (area.scope !== 'company') return;
    socketEmitter.emit('update', {
        type: 'update',
        module: 'plugins',
        companyId: String(companyId),
        data: { action: 'data_changed', pluginId: area.pluginId, key },
    });
}

async function getData({ companyId, uid, pluginId, key, scope }) {
    const area = areaOf({ pluginId, scope, uid });
    const name = keyOf(key);
    const row = await run(companyId, [{ ...area, key: name }, { json: 1, updatedAt: 1 }], 'findOne');
    if (!row) return null;
    return { key: name, scope: area.scope, value: JSON.parse(row.json), updatedAt: row.updatedAt };
}

async function setData({ companyId, uid, pluginId, key, value, scope }) {
    const area = areaOf({ pluginId, scope, uid });
    const name = keyOf(key);
    const { maxKeys, maxValueBytes } = limits();
    const { json, size } = encode(value, maxValueBytes);
    const filter = { ...area, key: name };
    const existing = await run(companyId, [filter, { _id: 1 }], 'findOne');
    if (!existing) {
        const count = await run(companyId, [area], 'countDocuments');
        if (count >= maxKeys) throw dataError('quota_exceeded', `This app may keep at most ${maxKeys} keys here.`, 413);
    }
    const write = () => run(companyId, [filter, { $set: { json, size } }, { upsert: true }], 'updateOne');
    try {
        await write();
    } catch (error) {
        // Two first writes of one key race to insert it; the loser finds the row and updates it.
        if (error && error.code === 11000) await write();
        else throw error;
    }
    announce(companyId, area, name);
    return { key: name, scope: area.scope, size, updatedAt: new Date() };
}

async function deleteData({ companyId, uid, pluginId, key, scope }) {
    const area = areaOf({ pluginId, scope, uid });
    const name = keyOf(key);
    const result = await run(companyId, [{ ...area, key: name }], 'deleteOne');
    const deleted = Boolean(result && result.deletedCount);
    if (deleted) announce(companyId, area, name);
    return { key: name, scope: area.scope, deleted };
}

async function listData({ companyId, uid, pluginId, scope, prefix }) {
    const area = areaOf({ pluginId, scope, uid });
    const start = prefix === undefined || prefix === null ? '' : prefix;
    if (typeof start !== 'string' || !PREFIX.test(start)) throw invalid('prefix must be at most 200 letters, digits, dots, underscores, colons or hyphens.');
    const query = start ? { ...area, key: { $regex: `^${escapeRegex(start)}` } } : area;
    const rows = await run(companyId, [query, { key: 1, size: 1, updatedAt: 1 }, { sort: { key: 1 }, limit: LIST_LIMIT, lean: true }], 'find');
    return (rows || []).map((row) => ({ key: row.key, size: row.size, updatedAt: row.updatedAt }));
}

const countAll = (companyId, pluginId) => run(companyId, [{ pluginId }], 'countDocuments');
const removeAll = (companyId, pluginId) => run(companyId, [{ pluginId }], 'deleteMany');

module.exports = {
    getData,
    setData,
    deleteData,
    listData,
    countAll,
    removeAll,
    limits,
    SCOPES,
    LIST_LIMIT,
    DEFAULT_MAX_KEYS,
    DEFAULT_MAX_VALUE_BYTES,
};
