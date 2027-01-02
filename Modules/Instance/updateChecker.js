const os = require('os');
const axios = require('axios');
const semver = require('semver');
const logger = require('../../Config/loggerConfig');
const cache = require('../../Config/cache');
const buildInfo = require('../../Config/buildInfo');
const { getInstanceId } = require('../../Config/instanceId');
const { repository } = require('../../package.json');

const CACHE_KEY = 'instance:update-check';
const DEFAULT_TTL_S = 12 * 3600;
const DEFAULT_INTERVAL_MS = 12 * 3600 * 1000;
const REQUEST_TIMEOUT = 10000;
const REGISTRY_URL = 'https://registry.alianhub.com';

let timer = null;

function isEnabled() {
    return (process.env.UPDATE_AUTO_CHECK || 'true').toLowerCase() !== 'false';
}

function repoSlug() {
    const url = typeof repository === 'string' ? repository : repository?.url;
    if (!url) return null;
    const m = String(url).match(/github\.com[/:]([^/]+\/[^/.]+)/);
    return m ? m[1] : null;
}

function buildPayload(instanceId, version) {
    return {
        instanceId,
        version,
        nodeVersion: process.version,
        os: os.type(),
        platform: os.platform(),
        url: process.env.APIURL || '',
        channel: (process.env.UPDATE_CHANNEL || 'stable').toLowerCase(),
    };
}

async function fetchFromRegistry(baseUrl, currentVersion) {
    const instanceId = getInstanceId();
    const payload = instanceId ? buildPayload(instanceId, currentVersion) : undefined;

    const { data } = await axios.post(`${baseUrl}/v1/update/check`, payload || { version: currentVersion }, {
        timeout: REQUEST_TIMEOUT,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'AlianHub-Instance' },
    });
    return {
        version: String(data.latestVersion || data.version || '').replace(/^v/, ''),
        releaseDate: data.releaseDate || null,
        changelog: data.changelog || '',
        highlights: Array.isArray(data.highlights) ? data.highlights : [],
        minNodeVersion: data.minNodeVersion || null,
        migrationNotes: data.migrationNotes || null,
        downloadUrl: data.downloadUrl || null,
        url: data.url || null,
    };
}

async function fetchFromGitHub() {
    const slug = repoSlug();
    if (!slug) return null;
    const { data } = await axios.get(`https://api.github.com/repos/${slug}/releases/latest`, {
        timeout: REQUEST_TIMEOUT,
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AlianHub-Instance' },
    });
    return {
        version: String(data.tag_name || '').replace(/^v/, ''),
        releaseDate: data.published_at || null,
        changelog: data.body || '',
        minNodeVersion: null,
        migrationNotes: null,
        downloadUrl: null,
        url: data.html_url,
    };
}

async function checkForUpdate() {
    const cached = await cache.get(CACHE_KEY);
    if (cached) return cached;

    const build = buildInfo.summary();
    const currentVersion = build.release || build.version;

    let latest = null;
    let source = 'unknown';

    try {
        latest = await fetchFromRegistry(REGISTRY_URL, currentVersion);
        source = 'registry';
    } catch (err) {
        logger.warn(`update check: registry failed: ${err.message}`);
    }

    if (!latest) {
        try {
            latest = await fetchFromGitHub();
            source = 'github';
        } catch (err) {
            logger.warn(`update check: GitHub failed: ${err.message}`);
        }
    }

    if (!latest || !latest.version) {
        const result = { updateAvailable: false, currentVersion, latestVersion: null, source, error: 'Could not reach a release source.' };
        await cache.set(CACHE_KEY, result, 600);
        return result;
    }

    const updateAvailable = Boolean(semver.valid(latest.version) && semver.valid(currentVersion) && semver.gt(latest.version, currentVersion));

    const result = {
        updateAvailable,
        currentVersion,
        latestVersion: latest.version,
        releaseDate: latest.releaseDate,
        changelog: latest.changelog,
        highlights: latest.highlights || [],
        minNodeVersion: latest.minNodeVersion,
        migrationNotes: latest.migrationNotes,
        downloadUrl: latest.downloadUrl,
        releaseUrl: latest.url,
        source,
    };

    await cache.set(CACHE_KEY, result, DEFAULT_TTL_S);
    return result;
}

function clearCache() {
    return cache.del(CACHE_KEY);
}

function startPeriodicCheck(intervalMs = DEFAULT_INTERVAL_MS) {
    stopPeriodicCheck();
    if (!isEnabled()) return;
    const interval = Number(process.env.UPDATE_CHECK_INTERVAL_HOURS || 0) * 3600 * 1000 || intervalMs;
    timer = setInterval(() => {
        checkForUpdate().catch((err) => logger.warn(`periodic update check failed: ${err.message}`));
    }, interval);
    if (timer.unref) timer.unref();
}

function stopPeriodicCheck() {
    if (timer) { clearInterval(timer); timer = null; }
}

function scheduleStartupCheck() {
    if (!isEnabled()) return;
    const t = setTimeout(() => {
        checkForUpdate().catch(() => {});
    }, 60_000);
    if (t.unref) t.unref();
}

module.exports = { checkForUpdate, clearCache, startPeriodicCheck, stopPeriodicCheck, scheduleStartupCheck, isEnabled };
