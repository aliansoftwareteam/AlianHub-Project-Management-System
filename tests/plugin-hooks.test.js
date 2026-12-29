jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Modules/Agents/engine/safeFetch', () => ({ safeFetch: jest.fn() }));
jest.mock('../Modules/Plugins/helpers/lifecycle', () => ({ listPlugins: jest.fn(), getPlugin: jest.fn() }));

const crypto = require('crypto');
const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const { safeFetch } = require('../Modules/Agents/engine/safeFetch');
const lifecycle = require('../Modules/Plugins/helpers/lifecycle');
const secretField = require('../utils/secretField');
const pluginHooks = require('../Modules/Plugins/helpers/pluginHooks');
const { validateManifest, hookSpecOf } = require('../Modules/Plugins/helpers/manifest');
const { SCHEMA_TYPE } = require('../Config/schemaType');

const C = '6f0000000000000000000c01';
const PROJECT = '6f0000000000000000000b01';
const PERSONAL = '6f0000000000000000000b02';
const TASK = '6f0000000000000000000d01';
const CHAT = '6f0000000000000000000d02';
const SECRET = 'a-known-signing-secret';

const plugin = (overrides = {}) => ({
    pluginId: 'release-notes', status: 'active', permissions: ['tasks:read'],
    hooks: ['task.created', 'comment.created'], webhookUrl: 'https://hooks.example.com/alianhub', ...overrides,
});

const envelope = (overrides = {}) => ({
    id: 'e1', companyId: C, type: 'task.created', occurredAt: '2026-12-16T10:00:00.000Z',
    actor: { userId: null, kind: 'user' }, scope: { projectId: PROJECT, sprintId: null },
    entity: { kind: 'task', id: TASK, key: 'REL-1' }, data: { _id: TASK, TaskName: 'Ship it' },
    changedFields: [], previous: null, ...overrides,
});

const logs = () => MongoDbCrudOpration.mock.calls
    .filter(([, op, method]) => op.type === SCHEMA_TYPE.PLUGIN_HOOK_LOGS && method === 'save')
    .map(([, op]) => op.data);

let sealed;
beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    pluginHooks._resetRateLimits();
    sealed = secretField.encrypt(SECRET);
    lifecycle.listPlugins.mockResolvedValue([plugin()]);
    lifecycle.getPlugin.mockResolvedValue(plugin());
    MongoDbCrudOpration.mockImplementation(async (companyId, op, method) => {
        if (op.type === SCHEMA_TYPE.PLUGINS && method === 'findOne') return { webhookSecret: sealed };
        if (op.type === SCHEMA_TYPE.PLUGINS && method === 'updateOne') { sealed = op.data[1].$set.webhookSecret; return {}; }
        if (op.type === SCHEMA_TYPE.PROJECTS) return { isPersonal: String(op.data[0]._id) === PERSONAL };
        if (op.type === SCHEMA_TYPE.TASKS) return { mainChat: String(op.data[0]._id) === CHAT };
        if (op.type === SCHEMA_TYPE.PLUGIN_HOOK_LOGS && method === 'find') return [{ event: 'task.created', success: true }];
        return {};
    });
    safeFetch.mockResolvedValue({ status: 200 });
});

describe('hooks in the manifest', () => {
    const base = { id: 'x', name: 'X', version: '1.0.0' };

    it('reads a bare event list and { events, webhookUrl }', () => {
        expect(hookSpecOf({ hooks: ['task.created'] })).toEqual({ events: ['task.created'], webhookUrl: '' });
        expect(hookSpecOf({ hooks: { events: ['task.created'], webhookUrl: 'https://a.example' } }))
            .toEqual({ events: ['task.created'], webhookUrl: 'https://a.example' });
    });

    it('refuses an unknown event and a webhook URL that is not https', () => {
        expect(validateManifest({ ...base, hooks: { events: ['task.exploded'] } }).errors.join()).toMatch(/Unknown hook events/);
        expect(validateManifest({ ...base, hooks: { events: ['task.created'], webhookUrl: 'http://hooks.example.com' } }).errors.join()).toMatch(/webhookUrl/);
        expect(validateManifest({ ...base, hooks: { events: ['task.created'], webhookUrl: 'https://hooks.example.com' } }).valid).toBe(true);
    });
});

describe('delivery', () => {
    it('posts the event signed with the installation secret', async () => {
        await pluginHooks.dispatchToPlugins(envelope());
        expect(safeFetch).toHaveBeenCalledTimes(1);
        const [url, opts] = safeFetch.mock.calls[0];
        expect(url).toBe('https://hooks.example.com/alianhub');
        const body = JSON.parse(opts.data);
        expect(body).toMatchObject({ event: 'task.created', pluginId: 'release-notes', companyId: C, entity: { id: TASK }, data: { TaskName: 'Ship it' } });
        const expected = 'sha256=' + crypto.createHmac('sha256', SECRET).update(opts.data).digest('hex');
        expect(opts.headers['X-AlianHub-Signature']).toBe(expected);
        expect(opts.headers['X-AlianHub-Delivery']).toBe(body.deliveryId);
        expect(opts.maxRedirects).toBe(0);
        expect(logs()).toEqual([expect.objectContaining({ pluginId: 'release-notes', event: 'task.created', attempt: 1, success: true, statusCode: 200 })]);
    });

    it('makes and seals a secret the first time one is needed', async () => {
        sealed = undefined;
        await pluginHooks.dispatchToPlugins(envelope());
        expect(secretField.isEncrypted(sealed)).toBe(true);
        const secret = secretField.decrypt(sealed);
        const [, opts] = safeFetch.mock.calls[0];
        expect(opts.headers['X-AlianHub-Signature']).toBe('sha256=' + crypto.createHmac('sha256', secret).update(opts.data).digest('hex'));
    });

    it('sends nothing for an event the plugin did not ask for, or lacks the scope to read', async () => {
        await pluginHooks.dispatchToPlugins(envelope({ type: 'task.renamed' }));
        await pluginHooks.dispatchToPlugins(envelope({ type: 'comment.created', entity: { kind: 'comment', id: TASK } }));
        expect(safeFetch).not.toHaveBeenCalled();
    });

    it('sends nothing for an inactive plugin or one without a webhook URL', async () => {
        lifecycle.listPlugins.mockResolvedValue([plugin({ status: 'inactive' }), plugin({ pluginId: 'b', webhookUrl: '' })]);
        await pluginHooks.dispatchToPlugins(envelope());
        expect(safeFetch).not.toHaveBeenCalled();
    });

    it('keeps tasks in a personal list and conversations to themselves', async () => {
        await pluginHooks.dispatchToPlugins(envelope({ scope: { projectId: PERSONAL } }));
        await pluginHooks.dispatchToPlugins(envelope({ entity: { kind: 'task', id: CHAT } }));
        expect(safeFetch).not.toHaveBeenCalled();
    });

    it('retries a server error after 1s, 5s and 30s, then stops', async () => {
        jest.useFakeTimers();
        safeFetch.mockResolvedValue({ status: 503 });
        await pluginHooks.dispatchToPlugins(envelope());
        expect(safeFetch).toHaveBeenCalledTimes(1);
        for (const [i, delay] of pluginHooks.RETRY_DELAYS_MS.entries()) {
            await jest.advanceTimersByTimeAsync(delay - 1);
            expect(safeFetch).toHaveBeenCalledTimes(i + 1);
            await jest.advanceTimersByTimeAsync(1);
            expect(safeFetch).toHaveBeenCalledTimes(i + 2);
        }
        await jest.advanceTimersByTimeAsync(120000);
        expect(safeFetch).toHaveBeenCalledTimes(4);
        expect(logs().map((entry) => entry.attempt)).toEqual([1, 2, 3, 4]);
        const ids = new Set(safeFetch.mock.calls.map(([, opts]) => opts.headers['X-AlianHub-Delivery']));
        expect(ids.size).toBe(1);
    });

    it('retries a network failure but not a refusal', async () => {
        jest.useFakeTimers();
        safeFetch.mockRejectedValueOnce(new Error('connect ECONNREFUSED')).mockResolvedValueOnce({ status: 200 });
        await pluginHooks.dispatchToPlugins(envelope());
        await jest.advanceTimersByTimeAsync(1000);
        expect(logs().map((entry) => [entry.attempt, entry.success])).toEqual([[1, false], [2, true]]);

        jest.clearAllMocks();
        safeFetch.mockResolvedValue({ status: 401 });
        await pluginHooks.dispatchToPlugins(envelope());
        await jest.advanceTimersByTimeAsync(60000);
        expect(safeFetch).toHaveBeenCalledTimes(1);
    });

    it('drops deliveries past the per-minute limit', async () => {
        for (let i = 0; i < pluginHooks.RATE_LIMIT + 5; i += 1) await pluginHooks.dispatchToPlugins(envelope());
        expect(safeFetch).toHaveBeenCalledTimes(pluginHooks.RATE_LIMIT);
    });

    it('logs and does not send when the stored secret cannot be opened', async () => {
        sealed = `${secretField.PREFIX}broken:value:here`;
        await pluginHooks.dispatchToPlugins(envelope());
        expect(safeFetch).not.toHaveBeenCalled();
        expect(logs()[0]).toMatchObject({ success: false, error: expect.stringMatching(/signing secret/) });
    });
});

describe('admin actions', () => {
    it('reads the delivery history newest first', async () => {
        const data = await pluginHooks.history(C, 'release-notes');
        expect(data).toMatchObject({ webhookUrl: 'https://hooks.example.com/alianhub', events: ['task.created', 'comment.created'] });
        const [, op] = MongoDbCrudOpration.mock.calls.find(([, call, method]) => call.type === SCHEMA_TYPE.PLUGIN_HOOK_LOGS && method === 'find');
        expect(op.data[0]).toEqual({ pluginId: 'release-notes' });
        expect(op.data[2]).toMatchObject({ sort: { createdAt: -1 }, limit: 50 });
    });

    it('sends one test delivery without retrying it', async () => {
        jest.useFakeTimers();
        safeFetch.mockResolvedValue({ status: 500 });
        const outcome = await pluginHooks.sendTest(C, 'release-notes', 'u1');
        expect(outcome).toMatchObject({ success: false, statusCode: 500, deliveryId: expect.any(String) });
        expect(JSON.parse(safeFetch.mock.calls[0][1].data).event).toBe(pluginHooks.TEST_EVENT);
        await jest.advanceTimersByTimeAsync(60000);
        expect(safeFetch).toHaveBeenCalledTimes(1);
    });

    it('reveals the secret, and refuses when there is nowhere to send', async () => {
        await expect(pluginHooks.revealSecret(C, 'release-notes')).resolves.toEqual({ secret: SECRET });
        lifecycle.getPlugin.mockResolvedValue(plugin({ webhookUrl: '' }));
        await expect(pluginHooks.revealSecret(C, 'release-notes')).rejects.toMatchObject({ statusCode: 400, code: 'no_webhook' });
        lifecycle.getPlugin.mockResolvedValue(null);
        await expect(pluginHooks.history(C, 'gone')).rejects.toMatchObject({ statusCode: 404 });
    });
});
