const semver = require('semver');

const VALID_PERMISSIONS = [
    'tasks:read', 'tasks:write',
    'projects:read', 'projects:write',
    'users:read',
    'comments:read', 'comments:write',
    'time:read', 'time:write',
    'custom-fields:read', 'custom-fields:write',
    'settings:read',
];

const VALID_CATEGORIES = [
    'productivity', 'reporting', 'integrations', 'communication',
    'design', 'development', 'analytics', 'automation', 'other',
];

function validateManifest(manifest) {
    const errors = [];

    if (!manifest || typeof manifest !== 'object') {
        return { valid: false, errors: ['Manifest must be a JSON object'] };
    }

    if (!manifest.id || typeof manifest.id !== 'string' || !/^[a-z0-9-]+$/.test(manifest.id)) {
        errors.push('id is required and must be lowercase alphanumeric with hyphens');
    }
    if (!manifest.name || typeof manifest.name !== 'string') {
        errors.push('name is required and must be a string');
    }
    if (!manifest.version || !semver.valid(manifest.version)) {
        errors.push('version is required and must be valid semver');
    }
    if (manifest.minAppVersion && !semver.valid(manifest.minAppVersion)) {
        errors.push('minAppVersion must be valid semver when provided');
    }
    if (manifest.permissions) {
        if (!Array.isArray(manifest.permissions)) {
            errors.push('permissions must be an array');
        } else {
            const invalid = manifest.permissions.filter((p) => !VALID_PERMISSIONS.includes(p));
            if (invalid.length) errors.push(`Unknown permissions: ${invalid.join(', ')}`);
        }
    }
    if (manifest.category && !VALID_CATEGORIES.includes(manifest.category)) {
        errors.push(`category must be one of: ${VALID_CATEGORIES.join(', ')}`);
    }
    if (manifest.entryPoints && typeof manifest.entryPoints !== 'object') {
        errors.push('entryPoints must be an object');
    }

    return { valid: errors.length === 0, errors };
}

function isCompatible(minAppVersion, currentVersion) {
    if (!minAppVersion) return true;
    const clean = semver.coerce(currentVersion);
    const min = semver.coerce(minAppVersion);
    if (!clean || !min) return true;
    return semver.gte(clean, min);
}

module.exports = { validateManifest, isCompatible, VALID_PERMISSIONS, VALID_CATEGORIES };
