const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');
const client = require('./client');
const { forEachCompany } = require('./companies');

const FIELDS = Object.freeze(['installs', 'uninstalls', 'hookDelivered', 'hookFailed', 'apiCalls', 'apiErrors']);
const REPORTED_SOURCES = ['seed', 'store'];
const FLUSH_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const RESEND_DAYS = 7;
const MAX_INPUT = 2000;
const MAX_MESSAGE = 300;
const MAX_MESSAGES_A_DAY = 50;
const TOP_ERRORS = 10;
const OTHER_ERRORS = 'Other errors';

const dayOf = (time) => new Date(time).toISOString().slice(0, 10);

let pending = new Map();
let messagesSeen = new Map();
let timer = null;

function add(pluginId, message, field) {
    const day = dayOf(Date.now());
    const key = JSON.stringify([day, pluginId, message]);
    const row = pending.get(key) || { day, pluginId, message, counts: {} };
    row.counts[field] = (row.counts[field] || 0) + 1;
    pending.set(key, row);
    if (timer) return;
    timer = setTimeout(() => { flush().catch((error) => logger.warn(`[marketplace] usage not saved: ${error.message}`)); }, FLUSH_MS);
    if (timer.unref) timer.unref();
}

function count(pluginId, field) {
    if (pluginId && FIELDS.includes(field) && client.reportsUsage()) add(String(pluginId), '', field);
}

/* An app's error text can hold anything a person typed, so what could name someone goes before it is stored or sent. */
function cleanMessage(value) {
    return String(value ?? '').slice(0, MAX_INPUT)
        .replace(/\s+/g, ' ')
        .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[^\s@"'<>()]+/g, '[email]')
        .replace(/(https?:\/\/[^\s?#"'<>)]+)[?#][^\s"'<>)]*/gi, '$1')
        .replace(/\?[^\s"'<>)=]*=[^\s"'<>)]*/g, '')
        .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, '[id]')
        .replace(/\b(?=[\w-]*\d)[\w-]{20,}\b/g, '[id]')
        .replace(/\b(?=[a-f]*\d)[0-9a-f]{12,}\b/gi, '[id]')
        .replace(/\d{6,}/g, '[id]')
        .trim()
        .slice(0, MAX_MESSAGE);
}

/* An app that puts a new value in every message must not fill the table, so a day keeps a limited number of texts. */
function withinDailyTexts(pluginId, message) {
    const day = dayOf(Date.now());
    const key = `${day}:${pluginId}`;
    if (!messagesSeen.has(key)) {
        messagesSeen = new Map([...messagesSeen].filter(([seen]) => seen.startsWith(day)));
        messagesSeen.set(key, new Set());
    }
    const texts = messagesSeen.get(key);
    if (texts.has(message)) return message;
    if (texts.size >= MAX_MESSAGES_A_DAY) return OTHER_ERRORS;
    texts.add(message);
    return message;
}

function countError(pluginId, { message, source } = {}) {
    if (!client.reportsUsage()) return false;
    const text = cleanMessage(message);
    if (!text) return false;
    const place = typeof source === 'string' ? cleanMessage(source).slice(0, 100) : '';
    add(String(pluginId), withinDailyTexts(pluginId, place ? `${text.slice(0, MAX_MESSAGE - place.length - 3)} (${place})` : text), 'count');
    return true;
}

const usage = (data, method) => MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, { type: SCHEMA_TYPE.PLUGIN_USAGE, data }, method);

async function flush() {
    clearTimeout(timer);
    timer = null;
    if (!pending.size) return;
    const rows = [...pending.values()];
    pending = new Map();
    await usage([rows.map(({ day, pluginId, message, counts }) => ({
        updateOne: { filter: { day, pluginId, message }, update: { $inc: counts }, upsert: true },
    })), { ordered: false }], 'bulkWrite');
}

async function reportedIds() {
    const rows = await MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, {
        type: SCHEMA_TYPE.PLUGIN_REGISTRY,
        data: [{ source: { $in: REPORTED_SOURCES } }, { pluginId: 1 }],
    }, 'find');
    return (rows || []).map((row) => row.pluginId);
}

async function activeInstalls(pluginIds) {
    const byApp = new Map(pluginIds.map((pluginId) => [pluginId, new Map()]));
    await forEachCompany('counting installs', async (companyId) => {
        const rows = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PLUGINS,
            data: [{ status: 'active', pluginId: { $in: pluginIds } }, { pluginId: 1, version: 1 }],
        }, 'find');
        (rows || []).forEach(({ pluginId, version }) => {
            const versions = byApp.get(pluginId);
            versions.set(version, (versions.get(version) || 0) + 1);
        });
    });
    return byApp;
}

const totalOf = (versions) => [...versions.values()].reduce((sum, n) => sum + n, 0);
const mostUsed = (versions) => ([...versions.entries()].sort((a, b) => b[1] - a[1])[0] || [''])[0];

async function appsFor(day, installs) {
    const rows = await usage([{ day, pluginId: { $in: [...installs.keys()] } }], 'find');
    const apps = [];
    for (const [pluginId, versions] of installs) {
        const mine = (rows || []).filter((row) => row.pluginId === pluginId);
        const counts = mine.find((row) => !row.message);
        const errors = mine.filter((row) => row.message && row.count > 0)
            .sort((a, b) => b.count - a.count).slice(0, TOP_ERRORS)
            .map(({ message, count: times }) => ({ message, count: times }));
        const active = totalOf(versions);
        if (!active && !mine.length) continue;
        apps.push({
            pluginId,
            version: mostUsed(versions),
            activeInstalls: active,
            ...Object.fromEntries(FIELDS.map((field) => [field, (counts && counts[field]) || 0])),
            errors,
        });
    }
    return apps;
}

/* The days that ended and were not sent yet. An app only this server knows is never named to the store. */
async function sendUsage(now = Date.now()) {
    if (!client.reportsUsage()) return { sent: 0 };
    await flush();
    const { usageDay = '' } = await client.readState();
    const days = Array.from({ length: RESEND_DAYS }, (_, i) => dayOf(now - (RESEND_DAYS - i) * DAY_MS))
        .filter((day) => (usageDay ? day > usageDay : day === dayOf(now - DAY_MS)));
    if (!days.length) return { sent: 0 };
    const installs = await activeInstalls(await reportedIds());
    let sent = 0;
    for (const day of days) {
        const apps = await appsFor(day, installs);
        if (apps.length) {
            await client.authorised('post', '/usage', { day, apps });
            sent += 1;
        }
        await client.writeState({ usageDay: day });
    }
    return { sent };
}

function _reset() {
    clearTimeout(timer);
    timer = null;
    pending = new Map();
    messagesSeen = new Map();
}

module.exports = { count, countError, cleanMessage, flush, sendUsage, FIELDS, REPORTED_SOURCES, MAX_MESSAGES_A_DAY, OTHER_ERRORS, _reset };
