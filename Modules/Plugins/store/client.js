const axios = require('axios');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const { getInstanceId } = require('../../../Config/instanceId');
const secretField = require('../../../utils/secretField');
const { getAppVersion } = require('../helpers/version');

const DEFAULT_URL = 'https://account.alianhub.com/api/marketplace/v1';
const STATE_ID = 'marketplaceStore';
const TIMEOUT_MS = 10000;
const MAX_BYTES = 8 * 1024 * 1024;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

const isOff = (value) => String(value ?? '').trim().toLowerCase() === 'false';

/* http only on this machine: the server token and people's review text travel on this address. */
function baseUrl() {
    const value = String(process.env.MARKETPLACE_STORE_URL || '').trim() || DEFAULT_URL;
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname))) return null;
    return value.replace(/\/+$/, '');
}

const isEnabled = () => !isOff(process.env.MARKETPLACE_STORE) && Boolean(baseUrl());
const reportsUsage = () => isEnabled() && !isOff(process.env.MARKETPLACE_USAGE_REPORTS);
const developerUrl = () => (isEnabled() ? `${new URL(baseUrl()).origin}/developer` : '');

const system = (data, method) => MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, { type: SCHEMA_TYPE.SYSTEM, data }, method);

async function readState() {
    const row = await system([{ _id: STATE_ID }], 'findOne');
    return (row && row.value) || {};
}

const writeState = (fields) => system([
    { _id: STATE_ID },
    { $set: Object.fromEntries(Object.entries(fields).map(([key, value]) => [`value.${key}`, value])) },
    { upsert: true },
], 'updateOne');

const storeError = (message, statusCode, code) => Object.assign(new Error(message), { statusCode, code, fromStore: true });

async function send(method, path, { body, headers = {} } = {}) {
    const response = await axios.request({
        method,
        url: `${baseUrl()}${path}`,
        data: body,
        timeout: TIMEOUT_MS,
        maxContentLength: MAX_BYTES,
        maxRedirects: 0,
        headers: { Accept: 'application/json', 'User-Agent': 'AlianHub-Instance', ...headers },
        validateStatus: () => true,
    });
    if (response.status === 304) return { status: 304, headers: response.headers, data: null };
    const answer = response.data;
    if (response.status < 200 || response.status >= 300 || !answer || answer.status !== true) {
        throw storeError(`The marketplace answered ${response.status}`, response.status, answer?.data?.code);
    }
    return { status: response.status, headers: response.headers, data: answer.data };
}

let registering = null;

async function register() {
    const url = baseUrl();
    const { data } = await send('post', '/servers', { body: { instanceId: getInstanceId(), version: getAppVersion() } });
    if (!data || typeof data.token !== 'string' || !data.token) throw storeError('The marketplace gave this server no token', 502, 'no_token');
    await writeState({ serverId: String(data.serverId || ''), token: secretField.encrypt(data.token), tokenUrl: url });
    return data.token;
}

const registerOnce = () => {
    if (!registering) registering = register().finally(() => { registering = null; });
    return registering;
};

/* A token is only ever sent to the store that gave it, so pointing the server at another store registers again. */
async function serverToken() {
    const state = await readState();
    const token = state.tokenUrl === baseUrl() ? secretField.decrypt(state.token) : null;
    return token || registerOnce();
}

const get = (path, headers) => send('get', path, { headers });

const forToken = (value, token) => (typeof value === 'function' ? value(token) : value);

/* `path` and `body` may be functions of the token: a reviewer's id is made from it, so a new token needs a new id. */
async function authorised(method, path, body) {
    const attempt = async (token) => (await send(method, forToken(path, token), {
        body: forToken(body, token),
        headers: { Authorization: `Bearer ${token}` },
    })).data;
    try {
        return await attempt(await serverToken());
    } catch (error) {
        if (!error.fromStore || error.statusCode !== 401) throw error;
        return attempt(await registerOnce());
    }
}

module.exports = { isEnabled, reportsUsage, baseUrl, developerUrl, readState, writeState, serverToken, get, authorised, DEFAULT_URL };
