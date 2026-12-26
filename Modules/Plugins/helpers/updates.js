const semver = require('semver');
const { isCompatible } = require('./manifest');

function addedPermissions(current = [], next = []) {
    const had = new Set(current || []);
    return [...new Set(next || [])].filter((permission) => !had.has(permission));
}

function settingsDefaults(settingsPanel) {
    const fields = Array.isArray(settingsPanel?.fields) ? settingsPanel.fields : [];
    return Object.fromEntries(fields
        .filter((field) => field && typeof field.key === 'string' && field.default !== undefined)
        .map((field) => [field.key, field.default]));
}

/* What the admin already set wins; a field the new version adds starts at its default. */
const mergeConfig = (config, settingsPanel) => ({ ...settingsDefaults(settingsPanel), ...(config || {}) });

/* The entries between the installed version and the new one, newest first. */
function changesSince(changelog, from, to) {
    return (Array.isArray(changelog) ? changelog : [])
        .filter((item) => semver.valid(item?.version) && semver.gt(item.version, from) && semver.lte(item.version, to))
        .sort((a, b) => semver.rcompare(a.version, b.version))
        .map(({ version, date, changes }) => ({ version, date: date || '', changes }));
}

function updateOf(installed, entry, appVersion) {
    if (!installed || !entry || !semver.valid(installed.version) || !semver.valid(entry.latestVersion)) return null;
    if (!semver.gt(entry.latestVersion, installed.version)) return null;
    return {
        latestVersion: entry.latestVersion,
        changelog: changesSince(entry.changelog, installed.version, entry.latestVersion),
        minAppVersion: entry.minAppVersion || '',
        compatible: isCompatible(entry.minAppVersion, appVersion),
        addedPermissions: addedPermissions(installed.permissions, entry.permissions),
    };
}

module.exports = { addedPermissions, settingsDefaults, mergeConfig, changesSince, updateOf };
