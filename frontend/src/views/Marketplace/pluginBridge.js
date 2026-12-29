export const PREFIX = 'alianhub:v1:';
export const DEFAULT_MAX_HEIGHT = 4000;
export const MAX_ERROR_REPORTS = 20;

/* Each method the iframe may call and the manifest permission it needs; the server checks both again. */
export const BRIDGE_METHODS = Object.freeze({
    getTasks: 'tasks:read',
    getProjects: 'projects:read',
    getUsers: 'users:read',
    getComments: 'comments:read',
    getConfig: null,
    getData: 'data:read',
    listData: 'data:read',
    setData: 'data:write',
    deleteData: 'data:write',
});

const MAX_REQUEST_ID = 64;
const MAX_PATH = 2048;

export function originOf(url) {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : null;
    } catch {
        return null;
    }
}

export function parseMessage(data) {
    if (!data || typeof data !== 'object' || typeof data.type !== 'string' || !data.type.startsWith(PREFIX)) return null;
    const payload = data.payload === undefined ? {} : data.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return { action: data.type.slice(PREFIX.length), payload };
}

const isRequestId = (id) => (typeof id === 'string' && id.length > 0 && id.length <= MAX_REQUEST_ID) || Number.isSafeInteger(id);

/* An in-app path: one leading slash, no scheme or protocol-relative host, nothing a browser would read as another site. */
export const isAppPath = (path) => typeof path === 'string' && path.length <= MAX_PATH && /^\/(?![/\\])/.test(path) && !/[\\\s]/.test(path);

function errorOf(error) {
    const body = error?.response?.data;
    return { code: body?.code || error?.code || 'failed', message: body?.statusText || error?.message || 'The call failed.' };
}

/*
 * The host side of the app protocol. `target()` is the iframe's window, `context()` what init carries,
 * `callApi(method, args)` the server call, `navigate(path)` returns whether the host went there.
 */
export function createPluginBridge({ plugin, target, context, callApi, navigate, resize, onError, reportError, maxHeight = DEFAULT_MAX_HEIGHT }) {
    const origin = originOf(plugin?.appUrl);
    const permissions = new Set(plugin?.permissions || []);

    const post = (action, payload) => {
        const win = target();
        if (win && origin) win.postMessage({ type: PREFIX + action, payload }, origin);
    };

    async function answerApi({ requestId, method, args }) {
        if (!isRequestId(requestId)) return;
        const reply = (body) => post('api-response', { requestId, ...body });
        if (typeof method !== 'string' || !Object.prototype.hasOwnProperty.call(BRIDGE_METHODS, method)) {
            reply({ error: { code: 'unknown_method', message: `Unknown method "${method}".` } });
            return;
        }
        const needs = BRIDGE_METHODS[method];
        if (needs && !permissions.has(needs)) {
            reply({ error: { code: 'permission_denied', message: `This plugin lacks permission: ${needs}` } });
            return;
        }
        if (args !== undefined && (args === null || typeof args !== 'object' || Array.isArray(args))) {
            reply({ error: { code: 'invalid_request', message: 'args must be an object.' } });
            return;
        }
        try {
            reply({ result: await callApi(method, args || {}) });
        } catch (error) {
            reply({ error: errorOf(error) });
        }
    }

    let reports = 0;

    /* An app in a loop reports without end; past a number of reports this page passes no more on. */
    function report({ message, source }) {
        if (typeof message !== 'string' || !message.trim() || reports >= MAX_ERROR_REPORTS) return;
        reports += 1;
        reportError?.({ message, source: typeof source === 'string' ? source : undefined });
    }

    function handleMessage(event) {
        if (!origin || event.origin !== origin || event.source !== target()) return false;
        const message = parseMessage(event.data);
        if (!message) return false;
        const { action, payload } = message;
        if (action === 'api') answerApi(payload);
        else if (action === 'navigate' && isAppPath(payload.path)) navigate(payload.path);
        else if (action === 'resize' && Number.isFinite(payload.height) && payload.height >= 0) resize(Math.min(Math.ceil(payload.height), maxHeight));
        else if (action === 'error') {
            report(payload);
            if (payload.fatal !== false) onError?.(payload);
        }
        else return false;
        return true;
    }

    const sendInit = () => post('init', context());
    const sendContextChanged = () => {
        const { projectId, locale, theme, taskId } = context();
        post('context-changed', taskId === undefined ? { projectId, locale, theme } : { projectId, locale, theme, taskId });
    };
    const sendDataChanged = (key) => post('data-changed', { key });

    return { origin, handleMessage, sendInit, sendContextChanged, sendDataChanged };
}
