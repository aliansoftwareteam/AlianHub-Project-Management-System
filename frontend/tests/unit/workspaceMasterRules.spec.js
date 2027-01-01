import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { config, flushPromises, mount } from '@vue/test-utils';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest, apiRequestWithoutCompnay: vi.fn() }));

import WorkspaceMasterRules from '@/views/Ai/WorkspaceMasterRules.vue';
import en from '@/locales/en.js';

const i18n = config.global.plugins[0];
i18n.global.setLocaleMessage('en', en);
const t = i18n.global.t;

const URL = '/api/v2/agents/master-rules';
const KINDS = ['read', 'files', 'read_apps', 'comment', 'draft', 'tasks', 'send', 'delete'];
const allowed = () => Object.fromEntries(KINDS.map((kind) => [kind, 'self']));
const ok = (data) => Promise.resolve({ data: { status: true, data } });
const refused = (statusText) => Promise.reject(Object.assign(new Error('Request failed'), { response: { status: 403, data: { status: false, statusText } } }));
const RULES = { words: 'Never share client names.', limits: { ...allowed(), send: 'never' }, updatedBy: { _id: 'u2', name: 'Ada Admin' }, updatedAt: '2026-12-01T10:00:00.000Z' };

const serve = ({ mayChange = false, onPut = null, rules = RULES } = {}) => {
    apiRequest.mockImplementation((method, url, body) => {
        if (method === 'get' && url === URL) return ok({ ...rules, mayChange });
        if (method === 'put' && url === URL) return onPut ? onPut(body) : ok({ ...body, updatedBy: { _id: 'u1', name: 'Omar Owner' }, updatedAt: '2026-12-24T09:00:00.000Z', mayChange: true });
        return ok({});
    });
};

const open = async (setup, provide = {}) => {
    serve(setup);
    const wrapper = mount(WorkspaceMasterRules, { global: { mocks: { $t: t }, provide } });
    await flushPromises();
    return wrapper;
};
const liveSocket = () => {
    const listeners = {};
    const socket = { on: vi.fn((event, handler) => { listeners[event] = handler; }), off: vi.fn() };
    return { listeners, provide: { $socket: ref(socket) } };
};
const puts = () => apiRequest.mock.calls.filter(([method]) => method === 'put');

beforeEach(() => { apiRequest.mockReset(); });

describe('the master rules card', () => {
    it('shows a member the rules, who changed them and when, and lets them change nothing', async () => {
        const wrapper = await open();
        expect(wrapper.get('[data-test="master-rules-words"]').element.value).toBe('Never share client names.');
        expect(wrapper.get('[data-test="master-rules-words"]').attributes('readonly')).toBeDefined();
        expect(wrapper.get('[data-test="master-limit-send"]').element.value).toBe('never');
        expect(wrapper.get('[data-test="master-limit-send"]').attributes('disabled')).toBeDefined();
        expect(wrapper.find('[data-test="master-rules-save"]').exists()).toBe(false);
        expect(wrapper.get('[data-test="master-rules-changed"]').text()).toContain('Ada Admin');
        expect(wrapper.text()).toContain(t('Accounts.policy_read_only'));
    });

    it('offers reads only Allowed or Never, and every other kind Ask first too', async () => {
        const wrapper = await open({ mayChange: true });
        const choices = (kind) => wrapper.findAll(`[data-test="master-limit-${kind}"] option`).map((option) => option.element.value);
        ['read', 'files', 'read_apps'].forEach((kind) => expect(choices(kind)).toEqual(['self', 'never']));
        ['comment', 'draft', 'tasks', 'send', 'delete'].forEach((kind) => expect(choices(kind)).toEqual(['self', 'ask', 'never']));
    });

    it('lets an owner save new words and limits once something changed', async () => {
        const wrapper = await open({ mayChange: true });
        const save = wrapper.get('[data-test="master-rules-save"]');
        expect(save.attributes('disabled')).toBeDefined();
        await wrapper.get('[data-test="master-rules-words"]').setValue('Ask before you write to a client.');
        await wrapper.get('[data-test="master-limit-tasks"]').setValue('ask');
        expect(save.attributes('disabled')).toBeUndefined();
        await save.trigger('click');
        await flushPromises();
        expect(puts()).toHaveLength(1);
        expect(puts()[0][2]).toEqual({ words: 'Ask before you write to a client.', limits: { ...allowed(), send: 'never', tasks: 'ask' } });
        expect(wrapper.find('[data-test="master-rules-saved"]').exists()).toBe(true);
        expect(wrapper.get('[data-test="master-rules-changed"]').text()).toContain('Omar Owner');
        expect(wrapper.get('[data-test="master-rules-save"]').attributes('disabled')).toBeDefined();
    });

    it('says why a save was refused and keeps what the person wrote', async () => {
        const wrapper = await open({ mayChange: true, onPut: () => refused('Owner/admin only.') });
        await wrapper.get('[data-test="master-rules-words"]').setValue('New words');
        await wrapper.get('[data-test="master-rules-save"]').trigger('click');
        await flushPromises();
        expect(wrapper.get('[data-test="master-rules-error"]').text()).toBe('Owner/admin only.');
        expect(wrapper.get('[data-test="master-rules-words"]').element.value).toBe('New words');
    });

    it('keeps what the person writes while a save is on its way', async () => {
        let answer;
        const wrapper = await open({ mayChange: true, onPut: () => new Promise((resolve) => { answer = resolve; }) });
        const words = wrapper.get('[data-test="master-rules-words"]');
        await words.setValue('First rule.');
        await wrapper.get('[data-test="master-rules-save"]').trigger('click');
        await words.setValue('First rule. Second rule.');
        await wrapper.get('[data-test="master-limit-draft"]').setValue('ask');
        answer({ data: { status: true, data: { ...RULES, words: 'First rule.', mayChange: true } } });
        await flushPromises();
        expect(words.element.value).toBe('First rule. Second rule.');
        expect(wrapper.get('[data-test="master-limit-draft"]').element.value).toBe('ask');
        expect(wrapper.get('[data-test="master-rules-save"]').attributes('disabled')).toBeUndefined();
        expect(wrapper.find('[data-test="master-rules-saved"]').exists()).toBe(false);
    });

    it('says it in our own words when a save did not get through', async () => {
        const wrapper = await open({ mayChange: true, onPut: () => Promise.reject(new Error('Network Error')) });
        await wrapper.get('[data-test="master-rules-words"]').setValue('New words');
        await wrapper.get('[data-test="master-rules-save"]').trigger('click');
        await flushPromises();
        expect(wrapper.get('[data-test="master-rules-error"]').text()).toBe(t('MasterRules.save_failed'));
    });

    it('says when the rules could not be loaded, and when nobody set any yet', async () => {
        apiRequest.mockImplementation(() => refused('Members only.'));
        const failed = mount(WorkspaceMasterRules, { global: { mocks: { $t: t } } });
        await flushPromises();
        expect(failed.get('[data-test="master-rules-load-error"]').text()).toBe('Members only.');
        const fresh = await open({ rules: { words: '', limits: allowed(), updatedBy: null, updatedAt: null } });
        expect(fresh.get('[data-test="master-rules-changed"]').text()).toBe(t('MasterRules.never_changed'));
    });

    it('shows the rules once they can be read again, and a later read that fails hides nothing', async () => {
        const { listeners, provide } = liveSocket();
        apiRequest.mockImplementation(() => Promise.reject(new Error('Network Error')));
        const wrapper = mount(WorkspaceMasterRules, { global: { mocks: { $t: t }, provide } });
        await flushPromises();
        expect(wrapper.get('[data-test="master-rules-load-error"]').text()).toBe(t('MasterRules.load_failed'));
        serve({});
        listeners.agentsChanged({ kind: 'master_rules' });
        await flushPromises();
        expect(wrapper.find('[data-test="master-rules-load-error"]').exists()).toBe(false);
        apiRequest.mockImplementation(() => Promise.reject(new Error('Network Error')));
        listeners.agentsChanged({ kind: 'master_rules' });
        await flushPromises();
        expect(wrapper.get('[data-test="master-rules-words"]').element.value).toBe(RULES.words);
    });

    it('reads the rules again when they change elsewhere, unless the person is editing', async () => {
        const { listeners, provide } = liveSocket();
        const wrapper = await open({ mayChange: true }, provide);
        const reads = () => apiRequest.mock.calls.filter(([method]) => method === 'get').length;
        listeners.agentsChanged({ kind: 'master_rules' });
        await flushPromises();
        expect(reads()).toBe(2);
        await wrapper.get('[data-test="master-rules-words"]').setValue('Half written');
        listeners.agentsChanged({ kind: 'master_rules' });
        listeners.agentsChanged({ kind: 'policy' });
        await flushPromises();
        expect(reads()).toBe(2);
    });
});
