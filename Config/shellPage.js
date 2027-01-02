const fs = require('fs');
const path = require('path');
const { chosenName } = require('./brand');
const { escapeHtml } = require('../utils/escapeHtml');
const brandImages = require('./brandImages');

/* Link previews (WhatsApp, Slack, LinkedIn, X) need absolute og:url and og:image, and one build
 * serves every domain, so index.html carries a token the server swaps for the address asked for. */
const ORIGIN_TOKEN = /__APP_ORIGIN__/g;
const SAFE_HOST = /^[a-z0-9.-]+(:\d{1,5})?$/i;

const configuredOrigin = (env) => {
    try {
        return new URL(env.APIURL).origin;
    } catch {
        return '';
    }
};

/* APIURL knows the public scheme when no trusted proxy reports it, so it wins for its own host. */
const originFor = (req, env = process.env) => {
    const host = req.get('host') || '';
    const configured = configuredOrigin(env);
    if (!SAFE_HOST.test(host)) return configured;
    if (configured && new URL(configured).host === host.toLowerCase()) return configured;
    return `${req.protocol}://${host}`;
};

/* The built page and manifest carry the shipped name; it is swapped only when this install was given another. */
const SHIPPED_NAME = /AlianHub/g;

const withName = (html) => {
    const name = chosenName();
    return name ? html.replace(SHIPPED_NAME, () => escapeHtml(name)) : html;
};

const cache = new Map();

const readShell = (indexFile) => {
    const { mtimeMs } = fs.statSync(indexFile);
    const held = cache.get(indexFile);
    if (held && held.mtimeMs === mtimeMs) return held.html;
    const html = fs.readFileSync(indexFile, 'utf8');
    cache.set(indexFile, { mtimeMs, html });
    return html;
};

const sendShell = (req, res, indexFile, next) => {
    let html;
    try {
        html = readShell(indexFile);
    } catch {
        return next ? next() : res.status(503).type('text/plain').send('The web app is not built on this server.');
    }
    return res.type('html').send(withName(html).replace(ORIGIN_TOKEN, originFor(req)));
};

const sendManifest = (res, manifestFile, next) => {
    const name = chosenName();
    if (!name) return next();
    try {
        return res.type('application/manifest+json').send(JSON.stringify({ ...JSON.parse(readShell(manifestFile)), name, short_name: name }));
    } catch {
        return next();
    }
};

/* What the manifest, the page and its link preview name, each replaced by the uploaded picture's own size of it. */
const PICTURE_PATH = /^\/(?:icons\/)?([a-z0-9-]+\.png)$/;
const uploadedPicture = (route) => {
    const [, name] = route.match(PICTURE_PATH) || [];
    return name ? brandImages.find(name) : '';
};

const SHELL_PATHS = new Set(['/', '/index.html']);
const MANIFEST_PATH = '/manifest.webmanifest';

/* Middleware rather than app.get, so the document stays a worker-handled shell path and not a server route. */
const shellPage = (indexFile) => {
    const manifestFile = path.join(path.dirname(indexFile), MANIFEST_PATH);
    return (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        if (req.path === MANIFEST_PATH) return sendManifest(res, manifestFile, next);
        if (SHELL_PATHS.has(req.path)) return sendShell(req, res, indexFile, next);
        const picture = uploadedPicture(req.path);
        return picture ? res.sendFile(picture) : next();
    };
};

module.exports = { originFor, sendShell, shellPage };
