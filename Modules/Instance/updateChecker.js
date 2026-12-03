const axios = require('axios');
const semver = require('semver');
const logger = require('../../Config/loggerConfig');
const { myCache } = require('../../Config/config');
const buildInfo = require('../../Config/buildInfo');
const { repository } = require('../../package.json');

const CACHE_KEY = 'instance:update-check';
const DEFAULT_TTL_S = 12 * 3600;
const DEFAULT_INTERVAL_MS = 12 * 3600 * 1000;
const REQUEST_TIMEOUT = 10000;

let timer = null;

function repoSlug() {
    const url = typeof repository === 'string' ? repository : repository?.url;
    if (!url) return null;
    const m = String(url).match(/github\.com[/:]([^/]+\/[^/.]+)/);
    return m ? m[1] : null;
}

function registryUrl() {
    return (process.env.REGISTRY_URL || '').replace(/\/+$/, '') || null;
}

async function fetchFromRegistry(baseUrl) {
    const { data } = await axios.get(`${baseUrl}/v1/releases/latest`, {
        timeout: REQUEST_TIMEOUT,
        headers: { Accept: 'application/json', 'User-Agent': 'AlianHub-Instance' },
    });
    return {
        version: String(data.version || '').replace(/^v/, ''),
        releaseDate: data.releaseDate || null,
        changelog: data.changelog || '',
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
    const cached = myCache.get(CACHE_KEY);
    if (cached) return cached;

    const build = buildInfo.summary();
    const currentVersion = build.release || build.version;

    let latest = null;
    let source = 'unknown';

    const registry = registryUrl();
    if (registry) {
        try {
            latest = await fetchFromRegistry(registry);
            source = 'registry';
        } catch (err) {
            logger.warn(`update check: registry (${registry}) failed: ${err.message}`);
        }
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
        myCache.set(CACHE_KEY, result, 600);
        return result;
    }

    const updateAvailable = Boolean(semver.valid(latest.version) && semver.valid(currentVersion) && semver.gt(latest.version, currentVersion));

    const result = {
        updateAvailable,
        currentVersion,
        latestVersion: latest.version,
        releaseDate: latest.releaseDate,
        changelog: latest.changelog,
        minNodeVersion: latest.minNodeVersion,
        migrationNotes: latest.migrationNotes,
        downloadUrl: latest.downloadUrl,
        releaseUrl: latest.url,
        source,
    };

    myCache.set(CACHE_KEY, result, DEFAULT_TTL_S);
    return result;
}

function clearCache() {
    myCache.del(CACHE_KEY);
}

function startPeriodicCheck(intervalMs = DEFAULT_INTERVAL_MS) {
    stopPeriodicCheck();
    if (process.env.UPDATE_AUTO_CHECK === 'false') return;
    const interval = Number(process.env.UPDATE_CHECK_INTERVAL_HOURS || 0) * 3600 * 1000 || intervalMs;
    timer = setInterval(() => {
        checkForUpdate().catch((err) => logger.warn(`periodic update check failed: ${err.message}`));
    }, interval);
    if (timer.unref) timer.unref();
}

function stopPeriodicCheck() {
    if (timer) { clearInterval(timer); timer = null; }
}

module.exports = { checkForUpdate, clearCache, startPeriodicCheck, stopPeriodicCheck };
