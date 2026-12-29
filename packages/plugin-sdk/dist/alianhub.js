/* @alianhub/plugin-sdk for a plain <script>. Generated from src/client.js by scripts/build.mjs. Do not edit. */
var AlianHub = (function () {
'use strict';

const PREFIX = 'alianhub:v1:';
const DEFAULT_TIMEOUT_MS = 15000;
const MAX_PATH = 2048;
const MAX_ERROR_TEXT = 2000;
const UNCAUGHT_PER_MINUTE = 20;
const LANGUAGE_TAGS = { ptBr: 'pt-BR', spa: 'es', ge: 'de', gr: 'el', ch: 'zh' };

const channels = new WeakMap();
const session = Math.random().toString(36).slice(2, 10);
let requests = 0;

class AlianHubError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'AlianHubError';
        this.code = code;
    }
}

/** AlianHub's language codes are its own, and `Intl` refuses some of them (`ptBr`). */
function languageTag(locale) {
    return LANGUAGE_TAGS[locale] || locale || 'en';
}

const isEmbedded = (page) => Boolean(page) && page.parent !== page;

function messageOf(data) {
    if (!data || typeof data !== 'object' || typeof data.type !== 'string' || !data.type.startsWith(PREFIX)) return null;
    const { payload } = data;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return { action: data.type.slice(PREFIX.length), payload };
}

function openChannel(page) {
    if (channels.has(page)) return channels.get(page);
    const channel = { origin: null, init: null, listeners: new Set() };
    page.addEventListener('message', (event) => {
        if (event.source !== page.parent || !/^https?:/.test(event.origin)) return;
        const message = messageOf(event.data);
        if (!message) return;
        if (channel.origin === null) {
            if (message.action !== 'init') return;
            channel.origin = event.origin;
        }
        if (event.origin !== channel.origin) return;
        if (message.action === 'init') channel.init = message.payload;
        channel.listeners.forEach((listener) => listener(message));
    });
    channels.set(page, channel);
    return channel;
}

/* AlianHub sends the context once, when the page has loaded, so listening starts with this file: a page that
 * calls createApp() late still gets it. */
if (isEmbedded(globalThis.window)) openChannel(globalThis.window);

function textOf(error) {
    if (typeof error === 'string') return error;
    const message = typeof error?.message === 'string' ? error.message : '';
    const name = typeof error?.name === 'string' && error.name !== 'Error' ? error.name : '';
    return [name, message].filter(Boolean).join(': ') || 'Unknown error';
}

function placeOf({ filename, lineno }) {
    const file = String(filename || '').split(/[?#]/)[0].split('/').pop();
    return file ? `${file}:${lineno}` : undefined;
}

function watchErrors(page, report) {
    let since = 0;
    let count = 0;
    const admit = () => {
        const now = Date.now();
        if (now - since >= 60000) {
            since = now;
            count = 0;
        }
        count += 1;
        return count <= UNCAUGHT_PER_MINUTE;
    };
    page.addEventListener('error', (event) => {
        if (admit()) report(event.error || event.message, { source: placeOf(event) });
    });
    page.addEventListener('unhandledrejection', (event) => {
        if (admit()) report(event.reason, { source: 'unhandledrejection' });
    });
}

function watchHeight(page, resize) {
    const root = page.document.documentElement;
    let last = null;
    new page.ResizeObserver(() => {
        const height = Math.ceil(root.getBoundingClientRect().height);
        if (height === last) return;
        last = height;
        resize(height);
    }).observe(root);
}

function subscribe(listeners, listener) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function createApp({ timeoutMs = DEFAULT_TIMEOUT_MS, autoResize = false, reportErrors = false, window: page = globalThis.window } = {}) {
    if (!isEmbedded(page)) return Promise.reject(new AlianHubError('not_embedded', 'This page is not open inside AlianHub.'));

    const channel = openChannel(page);
    const pending = new Map();
    const contextListeners = new Set();
    const dataListeners = new Set();
    const early = [];
    let context = null;

    const post = (action, payload) => page.parent.postMessage({ type: PREFIX + action, payload }, channel.origin);

    function call(method, args = {}) {
        return new Promise((resolve, reject) => {
            requests += 1;
            const requestId = `${session}-${requests}`;
            let plain;
            try {
                // The answer comes from a server that stores JSON, so a date or a framework's proxy is turned into JSON here.
                plain = JSON.parse(JSON.stringify(args));
            } catch {
                reject(new AlianHubError('invalid_request', `The arguments of ${method} must be JSON.`));
                return;
            }
            const timer = setTimeout(() => {
                pending.delete(requestId);
                reject(new AlianHubError('timeout', `AlianHub did not answer ${method} within ${timeoutMs} ms.`));
            }, timeoutMs);
            pending.set(requestId, { resolve, reject, timer });
            post('api', { requestId, method, args: plain });
        });
    }

    function settle({ requestId, result, error }) {
        const request = pending.get(requestId);
        if (!request) return;
        pending.delete(requestId);
        clearTimeout(request.timer);
        if (error) request.reject(new AlianHubError(error.code || 'failed', error.message || 'The call failed.'));
        else request.resolve(result);
    }

    function changeContext(changes) {
        const previous = context;
        context = Object.freeze({ ...previous, ...changes });
        contextListeners.forEach((listener) => listener(context, previous));
    }

    function resize(height) {
        if (!Number.isFinite(height) || height < 0) throw new AlianHubError('invalid_request', 'height must be a number of pixels, 0 or more.');
        post('resize', { height });
    }

    function navigate(path) {
        const isAppPath = typeof path === 'string' && path.length <= MAX_PATH && /^\/(?![/\\])/.test(path) && !/[\\\s]/.test(path);
        if (!isAppPath) throw new AlianHubError('invalid_request', 'path must be a path inside AlianHub that starts with one "/".');
        post('navigate', { path });
    }

    function reportError(error, { fatal = false, source } = {}) {
        const payload = { message: textOf(error).slice(0, MAX_ERROR_TEXT), fatal: fatal === true };
        if (source) payload.source = String(source);
        if (context) post('error', payload);
        else if (early.length < UNCAUGHT_PER_MINUTE) early.push(payload);
    }

    const app = {
        get context() { return context; },
        onContextChange: (listener) => subscribe(contextListeners, listener),
        onDataChange: (listener) => subscribe(dataListeners, listener),
        getTasks: (args) => call('getTasks', args),
        getProjects: (args) => call('getProjects', args),
        getUsers: (args) => call('getUsers', args),
        getComments: (args) => call('getComments', args),
        getConfig: () => call('getConfig'),
        getData: (args) => call('getData', args),
        setData: (args) => call('setData', args),
        deleteData: (args) => call('deleteData', args),
        listData: (args) => call('listData', args),
        navigate,
        resize,
        reportError,
    };

    if (reportErrors) watchErrors(page, reportError);

    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            reject(new AlianHubError('timeout', `AlianHub did not send the context within ${timeoutMs} ms.`));
        }, timeoutMs);

        const start = (payload) => {
            clearTimeout(timer);
            context = Object.freeze({ ...payload });
            early.splice(0).forEach((report) => post('error', report));
            if (autoResize) watchHeight(page, resize);
            resolve(app);
        };

        channel.listeners.add(({ action, payload }) => {
            if (action === 'init' && !context) start(payload);
            else if (action === 'init' || action === 'context-changed') changeContext(payload);
            else if (action === 'data-changed') dataListeners.forEach((listener) => listener(payload));
            else if (action === 'api-response') settle(payload);
        });

        if (channel.init) start(channel.init);
    });
}

return { AlianHubError, languageTag, createApp };
}());
