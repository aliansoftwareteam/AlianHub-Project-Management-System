const semver = require('semver');
const { validateFields } = require('./settingsFields');
const { validateWidgets } = require('./widgetRules');
const { CATEGORY_KEYS } = require('./catalogQuery');

const VALID_PERMISSIONS = [
    'tasks:read', 'tasks:write',
    'projects:read', 'projects:write',
    'users:read',
    'comments:read', 'comments:write',
    'time:read', 'time:write',
    'custom-fields:read', 'custom-fields:write',
    'settings:read',
    'data:read', 'data:write',
];

const VALID_PLUGIN_TYPES = ['feature', 'app'];

const VALID_CATEGORIES = CATEGORY_KEYS;

const VALID_HOOK_EVENTS = [
    'task.created', 'task.status_changed', 'task.assignee_changed',
    'task.priority_changed', 'task.due_date_changed', 'task.updated',
    'project.created', 'project.updated', 'project.archived',
    'comment.created', 'comment.updated',
    'page.created', 'page.updated',
];

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const MAX_CHANGELOG_ENTRIES = 50;
const MAX_CHANGES = 2000;
const MAX_SCREENSHOTS = 8;
const MAX_CAPTION = 200;
const MAX_URL = 2048;
const RELEASE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PANEL_LABEL = 40;

/* An app runs in an iframe beside the user's session: a javascript: or data: URL would run as AlianHub itself. */
function isAppUrl(value) {
    if (typeof value !== 'string') return false;
    let url;
    try { url = new URL(value); } catch { return false; }
    if (url.username || url.password) return false;
    return url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname));
}

/* A screenshot is an <img> on the Marketplace: an app URL, or a file this server serves (never //host). */
function isScreenshotUrl(value) {
    if (typeof value !== 'string' || !value || value.length > MAX_URL) return false;
    if (value.startsWith('/')) return !value.startsWith('//') && !value.includes('\\');
    return isAppUrl(value);
}

function validateScreenshots(screenshots) {
    if (!Array.isArray(screenshots) || screenshots.length > MAX_SCREENSHOTS) {
        return [`screenshots must be an array of at most ${MAX_SCREENSHOTS} entries`];
    }
    const errors = [];
    screenshots.forEach((shot, i) => {
        if (!shot || typeof shot !== 'object' || !isScreenshotUrl(shot.url)) {
            errors.push(`screenshots[${i}].url must be an https URL (http only on localhost) or a path on this server`);
        } else if (shot.caption !== undefined && (typeof shot.caption !== 'string' || shot.caption.length > MAX_CAPTION)) {
            errors.push(`screenshots[${i}].caption must be text of at most ${MAX_CAPTION} characters`);
        }
    });
    return errors;
}

/* A task tab: its label, and an app URL unless a first-party app draws it. */
function validateTaskPanel(panel) {
    if (!panel || typeof panel !== 'object' || Array.isArray(panel)) return ['entryPoints.taskPanel must be an object'];
    const errors = [];
    if (typeof panel.label !== 'string' || !panel.label.trim() || panel.label.length > MAX_PANEL_LABEL) {
        errors.push(`entryPoints.taskPanel.label must be text of 1 to ${MAX_PANEL_LABEL} characters`);
    }
    if (panel.url !== undefined && !isAppUrl(panel.url)) errors.push('entryPoints.taskPanel.url must be an https URL (http only on localhost)');
    if (panel.icon !== undefined && typeof panel.icon !== 'string') errors.push('entryPoints.taskPanel.icon must be a string');
    return errors;
}

const isReleaseDate = (value) => typeof value === 'string' && RELEASE_DATE.test(value) && !Number.isNaN(Date.parse(value));

/* A manifest names its hooks as a bare event list (logged, never delivered) or as { events, webhookUrl }. */
function hookSpecOf(manifest) {
    const hooks = manifest && manifest.hooks;
    if (Array.isArray(hooks)) return { events: hooks, webhookUrl: '' };
    if (hooks && typeof hooks === 'object') return { events: Array.isArray(hooks.events) ? hooks.events : [], webhookUrl: hooks.webhookUrl || '' };
    return { events: [], webhookUrl: manifest && typeof manifest.webhookUrl === 'string' ? manifest.webhookUrl : '' };
}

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
    if (manifest.pluginType && !VALID_PLUGIN_TYPES.includes(manifest.pluginType)) {
        errors.push(`pluginType must be one of: ${VALID_PLUGIN_TYPES.join(', ')}`);
    }
    if (manifest.pluginType === 'app') {
        if (!manifest.sidebar) {
            errors.push('Standalone apps must declare a sidebar entry');
        }
    }
    if (manifest.appUrl && !isAppUrl(manifest.appUrl)) {
        errors.push('appUrl must be an https URL (http only on localhost)');
    }
    if (manifest.changelog !== undefined) {
        if (!Array.isArray(manifest.changelog) || manifest.changelog.length > MAX_CHANGELOG_ENTRIES) {
            errors.push(`changelog must be an array of at most ${MAX_CHANGELOG_ENTRIES} entries`);
        } else {
            manifest.changelog.forEach((entry, i) => {
                if (!entry || typeof entry !== 'object' || !semver.valid(entry.version)) errors.push(`changelog[${i}].version must be valid semver`);
                else if (typeof entry.changes !== 'string' || !entry.changes || entry.changes.length > MAX_CHANGES) errors.push(`changelog[${i}].changes must be text of at most ${MAX_CHANGES} characters`);
                else if (entry.date !== undefined && typeof entry.date !== 'string') errors.push(`changelog[${i}].date must be a string`);
            });
        }
    }
    if (manifest.screenshots !== undefined) errors.push(...validateScreenshots(manifest.screenshots));
    if (manifest.releasedAt !== undefined && !isReleaseDate(manifest.releasedAt)) {
        errors.push('releasedAt must be a date written YYYY-MM-DD');
    }
    if (manifest.tags !== undefined && (!Array.isArray(manifest.tags) || manifest.tags.some((t) => typeof t !== 'string'))) {
        errors.push('tags must be an array of strings');
    }
    if (manifest.hooks) {
        const hooks = manifest.hooks;
        if (!Array.isArray(hooks) && (typeof hooks !== 'object' || !Array.isArray(hooks.events))) {
            errors.push('hooks must be an array of events or { events, webhookUrl }');
        } else {
            const { events, webhookUrl } = hookSpecOf(manifest);
            const invalid = events.filter((h) => !VALID_HOOK_EVENTS.includes(h));
            if (invalid.length) errors.push(`Unknown hook events: ${invalid.join(', ')}`);
            if (webhookUrl && !isAppUrl(webhookUrl)) errors.push('hooks.webhookUrl must be an https URL (http only on localhost)');
        }
    }
    if (manifest.entryPoints && typeof manifest.entryPoints !== 'object') {
        errors.push('entryPoints must be an object');
    } else if (manifest.entryPoints && manifest.entryPoints.taskPanel !== undefined) {
        errors.push(...validateTaskPanel(manifest.entryPoints.taskPanel));
    }
    if (manifest.sidebar) {
        if (typeof manifest.sidebar !== 'object') {
            errors.push('sidebar must be an object');
        } else {
            if (!manifest.sidebar.label || typeof manifest.sidebar.label !== 'string') {
                errors.push('sidebar.label is required and must be a string');
            }
            if (manifest.sidebar.icon && typeof manifest.sidebar.icon !== 'string') {
                errors.push('sidebar.icon must be a string');
            }
        }
    }
    if (manifest.settingsPanel) {
        if (typeof manifest.settingsPanel !== 'object') {
            errors.push('settingsPanel must be an object');
        } else {
            if (!manifest.settingsPanel.label || typeof manifest.settingsPanel.label !== 'string') {
                errors.push('settingsPanel.label is required and must be a string');
            }
            errors.push(...validateFields(manifest.settingsPanel.fields));
        }
    }
    if (manifest.widgets) errors.push(...validateWidgets(manifest.widgets, isAppUrl));

    return { valid: errors.length === 0, errors };
}

function isCompatible(minAppVersion, currentVersion) {
    if (!minAppVersion) return true;
    const clean = semver.coerce(currentVersion);
    const min = semver.coerce(minAppVersion);
    if (!clean || !min) return true;
    return semver.gte(clean, min);
}

module.exports = { validateManifest, isCompatible, isAppUrl, isScreenshotUrl, hookSpecOf, VALID_PERMISSIONS, VALID_CATEGORIES, VALID_PLUGIN_TYPES, VALID_HOOK_EVENTS };
