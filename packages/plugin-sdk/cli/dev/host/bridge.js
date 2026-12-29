export const PREFIX = 'alianhub:v1:';
export const PAGE_MAX_HEIGHT = 4000;
export const MAX_ERROR_REPORTS = 20;

/* The same table as AlianHub's own pluginBridge.js; test/mockHost.test.js runs both side by side. */
export const METHOD_PERMISSIONS = Object.freeze({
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

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isRequestId = (id) => (typeof id === 'string' && id.length > 0 && id.length <= 64) || Number.isSafeInteger(id);
const isAppPath = (path) => typeof path === 'string' && path.length <= 2048 && /^\/(?![/\\])/.test(path) && !/[\\\s]/.test(path);

/*
 * AlianHub's side of the protocol. Everything an app sends is passed to `log`, with the reason when AlianHub
 * would drop it: the real one drops it without a word.
 */
export function createBridge({ address, permissions = [], target, context, callApi, navigate, resize, onError, reportError = () => {}, maxHeight = PAGE_MAX_HEIGHT, log = () => {} }) {
    const { origin } = new URL(address);
    const held = new Set(permissions);
    let reports = 0;

    const post = (action, payload) => {
        const win = target();
        if (!win) return;
        log({ from: 'alianhub', type: PREFIX + action, payload });
        win.postMessage({ type: PREFIX + action, payload }, origin);
    };

    async function answer({ requestId, method, args }) {
        const reply = (body) => post('api-response', { requestId, ...body });
        const refuse = (code, message) => reply({ error: { code, message } });
        if (typeof method !== 'string' || !Object.hasOwn(METHOD_PERMISSIONS, method)) {
            refuse('unknown_method', `Unknown method "${method}".`);
            return;
        }
        const needs = METHOD_PERMISSIONS[method];
        if (needs && !held.has(needs)) {
            refuse('permission_denied', `This plugin lacks permission: ${needs}`);
            return;
        }
        if (args !== undefined && !isObject(args)) {
            refuse('invalid_request', 'args must be an object.');
            return;
        }
        try {
            reply({ result: await callApi(method, args || {}) });
        } catch (error) {
            refuse(error.code || 'failed', error.message || 'The call failed.');
        }
    }

    const actions = {
        api(payload) {
            if (!isRequestId(payload.requestId)) return 'requestId must be text of 1 to 64 characters or a whole number';
            // A refusal is posted at once, and the log should show the call before its answer.
            Promise.resolve(payload).then(answer);
            return '';
        },
        navigate({ path }) {
            if (!isAppPath(path)) return 'path must start with one "/" and have no spaces or backslashes';
            return navigate(path) === false ? 'AlianHub opens only pages of this workspace' : '';
        },
        resize({ height }) {
            if (!Number.isFinite(height) || height < 0) return 'height must be a number, 0 or more';
            return resize(Math.min(Math.ceil(height), maxHeight)) === false ? 'a dashboard widget keeps its size' : '';
        },
        error(payload) {
            const { message, source, fatal } = payload;
            if (typeof message === 'string' && message.trim() && reports < MAX_ERROR_REPORTS) {
                reports += 1;
                reportError({ message, source: typeof source === 'string' ? source : undefined });
            }
            if (fatal !== false) onError(payload);
            return '';
        },
    };

    function handleMessage(event) {
        if (event.source !== target() || typeof event.data?.type !== 'string' || !event.data.type.startsWith(PREFIX)) return false;
        const { type, payload = {} } = event.data;
        const entry = { from: 'app', type, payload };
        if (event.origin !== origin) {
            log({ ...entry, ignored: `it came from ${event.origin}, not from ${origin}` });
            return false;
        }
        const action = type.slice(PREFIX.length);
        let ignored = '';
        if (!isObject(payload)) ignored = 'payload must be an object';
        else if (!Object.hasOwn(actions, action)) ignored = 'AlianHub knows no such message';
        else ignored = actions[action](payload);
        log({ ...entry, ignored });
        return !ignored;
    }

    const sendInit = () => post('init', context());
    const sendContextChanged = () => {
        const { projectId, locale, theme, taskId } = context();
        post('context-changed', taskId === undefined ? { projectId, locale, theme } : { projectId, locale, theme, taskId });
    };
    const sendDataChanged = (key) => post('data-changed', { key });

    return { origin, handleMessage, sendInit, sendContextChanged, sendDataChanged };
}
