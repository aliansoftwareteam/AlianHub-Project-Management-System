const os = require('os');
const https = require('https');
const http = require('http');
const { getInstanceId } = require('../../Config/instanceId');
const buildInfo = require('../../Config/buildInfo');
const logger = require('../../Config/loggerConfig');

const TIMEOUT_MS = 10_000;

function isEnabled() {
    return (process.env.TELEMETRY_ENABLED || 'true').toLowerCase() !== 'false';
}

function buildPayload(instanceId, version) {
    return JSON.stringify({
        instanceId,
        version,
        nodeVersion: process.version,
        os: os.type(),
        platform: os.platform(),
    });
}

function post(url, body) {
    return new Promise((resolve) => {
        try {
            const parsed = new URL(url);
            const transport = parsed.protocol === 'https:' ? https : http;
            const req = transport.request(parsed, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, timeout: TIMEOUT_MS }, (res) => {
                res.resume();
                resolve(res.statusCode);
            });
            req.on('error', () => resolve(null));
            req.on('timeout', () => { req.destroy(); resolve(null); });
            req.end(body);
        } catch {
            resolve(null);
        }
    });
}

async function sendPing() {
    if (!isEnabled()) return;

    const registryUrl = (process.env.REGISTRY_URL || '').trim();
    if (!registryUrl) return;

    const instanceId = getInstanceId();
    if (!instanceId) return;

    const info = buildInfo.get();
    const version = info.version || '0.0.0';
    const body = buildPayload(instanceId, version);

    const status = await post(`${registryUrl.replace(/\/+$/, '')}/v1/telemetry/ping`, body);
    if (status && status >= 200 && status < 300) {
        logger.debug(`telemetry: ping accepted (${status})`);
    } else {
        logger.debug(`telemetry: ping failed (${status || 'timeout'})`);
    }
}

let startupTimer = null;

function scheduleStartupPing() {
    if (startupTimer) return;
    startupTimer = setTimeout(() => {
        startupTimer = null;
        sendPing().catch(() => {});
    }, 60_000);
    if (startupTimer.unref) startupTimer.unref();
}

module.exports = { sendPing, isEnabled, scheduleStartupPing };
