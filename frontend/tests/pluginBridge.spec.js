import { describe, expect, it, vi } from 'vitest';
import { createPluginBridge, parseMessage, isAppPath, originOf, PREFIX, DEFAULT_MAX_HEIGHT, MAX_ERROR_REPORTS } from '@/views/Marketplace/pluginBridge';

const APP = 'https://apps.example.test';

function setup(overrides = {}) {
    const frame = { postMessage: vi.fn() };
    const deps = {
        plugin: { pluginId: 'demo-app', appUrl: `${APP}/board/index.html`, permissions: ['tasks:read'] },
        target: () => frame,
        context: () => ({ companyId: 'c1', projectId: 'p1', userId: 'u1', locale: 'en', theme: 'dark', pluginId: 'demo-app', permissions: ['tasks:read'], appVersion: '15.1.0' }),
        callApi: vi.fn().mockResolvedValue([{ _id: 't1' }]),
        navigate: vi.fn(),
        resize: vi.fn(),
        onError: vi.fn(),
        ...overrides,
    };
    const bridge = createPluginBridge(deps);
    const send = (type, payload, extra = {}) => bridge.handleMessage({ origin: APP, source: frame, data: { type: PREFIX + type, payload }, ...extra });
    const posted = () => frame.postMessage.mock.calls.map(([message, origin]) => ({ ...message, origin }));
    return { bridge, frame, deps, send, posted };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('pluginBridge message checks', () => {
    it('reads only versioned alianhub envelopes', () => {
        expect(parseMessage({ type: 'alianhub:v1:api', payload: { requestId: 1 } })).toEqual({ action: 'api', payload: { requestId: 1 } });
        expect(parseMessage({ type: 'alianhub:v1:resize' })).toEqual({ action: 'resize', payload: {} });
        expect(parseMessage({ type: 'alianhub-plugin:navigate' })).toBeNull();
        expect(parseMessage('alianhub:v1:api')).toBeNull();
        expect(parseMessage({ type: 'alianhub:v1:api', payload: [] })).toBeNull();
        expect(parseMessage(null)).toBeNull();
    });

    it('takes the origin from the appUrl and refuses other schemes', () => {
        expect(originOf(`${APP}/x?y=1`)).toBe(APP);
        expect(originOf('javascript:alert(1)')).toBeNull();
        expect(originOf('not a url')).toBeNull();
    });

    it('accepts only in-app paths', () => {
        expect(isAppPath('/c1/project/p1')).toBe(true);
        for (const path of ['//evil.test/x', '/\\evil.test', 'https://evil.test', 'javascript:alert(1)', '/a b', '', 42]) expect(isAppPath(path)).toBe(false);
    });
});

describe('createPluginBridge', () => {
    it('sends init with the workspace context to the plugin origin only', () => {
        const { bridge, posted } = setup();
        bridge.sendInit();
        expect(posted()).toEqual([{ type: 'alianhub:v1:init', payload: expect.objectContaining({ companyId: 'c1', projectId: 'p1', userId: 'u1', locale: 'en', theme: 'dark', pluginId: 'demo-app', appVersion: '15.1.0' }), origin: APP }]);
    });

    it('sends only what changed on context-changed', () => {
        const { bridge, posted } = setup();
        bridge.sendContextChanged();
        expect(posted()[0]).toEqual({ type: 'alianhub:v1:context-changed', payload: { projectId: 'p1', locale: 'en', theme: 'dark' }, origin: APP });
    });

    it('ignores a message from another origin or another window', () => {
        const { send, deps } = setup();
        expect(send('api', { requestId: 1, method: 'getTasks' }, { origin: 'https://evil.test' })).toBe(false);
        expect(send('api', { requestId: 1, method: 'getTasks' }, { source: {} })).toBe(false);
        expect(deps.callApi).not.toHaveBeenCalled();
    });

    it('does nothing at all for a plugin without a usable appUrl', () => {
        const { bridge, frame } = setup({ plugin: { pluginId: 'x', appUrl: 'javascript:alert(1)', permissions: [] } });
        bridge.sendInit();
        expect(bridge.handleMessage({ origin: 'null', source: frame, data: { type: `${PREFIX}api`, payload: { requestId: 1, method: 'getConfig' } } })).toBe(false);
        expect(frame.postMessage).not.toHaveBeenCalled();
    });

    it('answers an API call with its result under the same requestId', async () => {
        const { send, deps, posted } = setup();
        send('api', { requestId: 'r1', method: 'getTasks', args: { filter: { ProjectID: 'p1' } } });
        await flush();
        expect(deps.callApi).toHaveBeenCalledWith('getTasks', { filter: { ProjectID: 'p1' } });
        expect(posted()).toEqual([{ type: 'alianhub:v1:api-response', payload: { requestId: 'r1', result: [{ _id: 't1' }] }, origin: APP }]);
    });

    it('refuses a method the manifest does not permit, without calling the server', async () => {
        const { send, deps, posted } = setup();
        send('api', { requestId: 2, method: 'getUsers' });
        await flush();
        expect(deps.callApi).not.toHaveBeenCalled();
        expect(posted()[0].payload).toEqual({ requestId: 2, error: { code: 'permission_denied', message: expect.stringContaining('users:read') } });
    });

    it('refuses an unknown method and bad args, and drops a call with no usable requestId', async () => {
        const { send, deps, posted } = setup();
        send('api', { requestId: 3, method: 'toString' });
        send('api', { requestId: 4, method: 'getTasks', args: [1] });
        send('api', { method: 'getTasks' });
        send('api', { requestId: { x: 1 }, method: 'getTasks' });
        await flush();
        expect(deps.callApi).not.toHaveBeenCalled();
        expect(posted().map((m) => m.payload.error.code)).toEqual(['unknown_method', 'invalid_request']);
    });

    it('passes the server refusal back to the plugin', async () => {
        const callApi = vi.fn().mockRejectedValue({ response: { data: { code: 'invalid_request', statusText: 'Filtering on "x" is not supported.' } } });
        const { send, posted } = setup({ callApi });
        send('api', { requestId: 5, method: 'getTasks', args: { filter: { x: 1 } } });
        await flush();
        expect(posted()[0].payload).toEqual({ requestId: 5, error: { code: 'invalid_request', message: 'Filtering on "x" is not supported.' } });
    });

    it('navigates only to in-app paths', () => {
        const { send, deps } = setup();
        send('navigate', { path: '/c1/project/p1' });
        send('navigate', { path: '//evil.test' });
        send('navigate', { path: 'https://evil.test' });
        expect(deps.navigate.mock.calls).toEqual([['/c1/project/p1']]);
    });

    it('caps a resize at the maximum height and ignores nonsense', () => {
        const { send, deps } = setup();
        send('resize', { height: 640.2 });
        send('resize', { height: 10 ** 9 });
        send('resize', { height: -5 });
        send('resize', { height: 'tall' });
        expect(deps.resize.mock.calls).toEqual([[641], [DEFAULT_MAX_HEIGHT]]);
    });

    it('reports a crash the plugin raises', () => {
        const { send, deps } = setup();
        send('error', { message: 'boom' });
        expect(deps.onError).toHaveBeenCalledWith({ message: 'boom' });
    });
});

describe('errors an app reports', () => {
    it('are passed on, and stop the app unless it says it can go on', () => {
        const reportError = vi.fn();
        const { send, deps } = setup({ reportError });
        send('error', { message: 'Chart failed', source: 'chart.js:4', fatal: false });
        expect(reportError).toHaveBeenCalledWith({ message: 'Chart failed', source: 'chart.js:4' });
        expect(deps.onError).not.toHaveBeenCalled();
        send('error', { message: 'Broken' });
        send('error', {});
        expect(reportError).toHaveBeenCalledTimes(2);
        expect(deps.onError).toHaveBeenCalledTimes(2);
    });

    it('stop being passed on when an app reports in a loop', () => {
        const reportError = vi.fn();
        const { send } = setup({ reportError });
        for (let i = 0; i < MAX_ERROR_REPORTS + 10; i += 1) send('error', { message: 'Again', fatal: false });
        expect(reportError).toHaveBeenCalledTimes(MAX_ERROR_REPORTS);
    });
});
