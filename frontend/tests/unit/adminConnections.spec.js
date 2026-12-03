import { beforeEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';
import { createStore } from 'vuex';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest }));

import AdminConnections from '@/views/Integrations/AdminConnections.vue';
import { forgetWorkspace } from '@/views/Integrations/workspaceCache';
import en from '@/locales/en.js';

const i18n = config.global.plugins[0];
i18n.global.setLocaleMessage('en', en);
const t = i18n.global.t;

const BASE = '/api/v2/connectors';
const MAYA = '6f0000000000000000000a03';
const OWNER = 1;
const ADMIN = 2;
const MEMBER = 3;

const ok = (data) => Promise.resolve({ data: { status: true, data } });
const refusal = (statusText) => Promise.reject({ response: { data: { status: false, statusText } } });

const storeFor = (roleType) => createStore({ modules: {
    settings: { namespaced: true, getters: { companyUserDetail: () => ({ roleType }), companyUsers: () => [] } },
    users: { namespaced: true, getters: { users: () => [{ _id: MAYA, Employee_Name: 'Maya Shah' }] } },
} });

const rowOf = (over = {}) => ({ connectionId: 'c1', userId: MAYA, provider: 'google', products: ['calendar'], scopes: ['openid'], status: 'connected', lastUsedAt: null, ...over });

const serve = ({ connections = [rowOf()], answers = {} } = {}) => {
    apiRequest.mockImplementation((method, url) => {
        const key = `${method} ${url.slice(BASE.length)}`;
        if (answers[key]) return answers[key]();
        if (key === 'get /members') return ok({ connections });
        return Promise.reject(new Error(`unexpected ${method} ${url}`));
    });
};

const open = async ({ roleType = OWNER, ...served } = {}) => {
    serve(served);
    const wrapper = mount(AdminConnections, { global: { plugins: [storeFor(roleType)], mocks: { $t: t } } });
    await flushPromises();
    return wrapper;
};

const callsTo = (method) => apiRequest.mock.calls.filter(([m]) => m === method).map(([, url]) => url.slice(BASE.length));

beforeEach(() => {
    forgetWorkspace();
    apiRequest.mockReset();
    document.body.innerHTML = '';
});

describe('who can see the members\' connections', () => {
    it('shows nothing and asks for nothing from a member', async () => {
        const wrapper = await open({ roleType: MEMBER });
        expect(wrapper.find('[data-test="admin-connections"]').exists()).toBe(false);
        expect(apiRequest).not.toHaveBeenCalled();
    });

    it.each([OWNER, ADMIN])('role %s reads the list and sees who is connected by name', async (roleType) => {
        const wrapper = await open({ roleType });
        expect(callsTo('get')).toEqual(['/members']);
        expect(wrapper.find(`[data-test="ac-member-${MAYA}"]`).text()).toContain('Maya Shah');
        const row = wrapper.find('[data-test="ac-row-c1"]');
        expect(row.text()).toContain(t('Connectors.conn.provider_google'));
        expect(row.text()).toContain(t('Connectors.conn.status_connected'));
    });
});

describe('ending a connection', () => {
    it('ends it after asking in a dialog, then reads the list again', async () => {
        const wrapper = await open({ answers: { 'delete /connections/c1': () => ok({}) } });
        serve({ connections: [], answers: { 'delete /connections/c1': () => ok({}) } });
        await wrapper.find('[data-test="ac-end-c1"]').trigger('click');
        await flushPromises();
        const dialog = document.querySelector('[data-test="cx-confirm"]');
        expect(dialog.textContent).toContain(t('Connectors.conn.end_title', { member: 'Maya Shah', provider: 'Google' }));
        expect(callsTo('delete')).toEqual([]);
        document.querySelector('[data-test="ac-end-confirm"]').click();
        await flushPromises();
        expect(callsTo('delete')).toEqual(['/connections/c1']);
        expect(document.querySelector('[data-test="cx-confirm"]')).toBeNull();
        expect(wrapper.find('[data-test="ac-empty"]').text()).toBe(t('Connectors.conn.admin_empty'));
    });

    it('does not end it when the dialog is cancelled', async () => {
        const wrapper = await open();
        await wrapper.find('[data-test="ac-end-c1"]').trigger('click');
        await flushPromises();
        document.querySelector('[data-test="cx-confirm-cancel"]').click();
        await flushPromises();
        expect(document.querySelector('[data-test="cx-confirm"]')).toBeNull();
        expect(callsTo('delete')).toEqual([]);
    });

    it('says in the locale\'s words when the list cannot be loaded', async () => {
        const wrapper = await open({ answers: { 'get /members': () => refusal('Nope.') } });
        expect(wrapper.find('[data-test="ac-load-error"]').text()).toBe('Nope.');
    });
});

describe('how the connections read', () => {
    const CUSTOM = 'custom_6b115651a6bca255c42945ca';

    it('names a custom app as its adder named it, never by its id, and marks it a custom app', async () => {
        const wrapper = await open({ connections: [rowOf({ connectionId: 'c2', provider: CUSTOM, name: 'Notion', custom: true, products: ['default'], scopes: ['default'] })] });
        const row = wrapper.find('[data-test="ac-row-c2"]');
        expect(row.text()).toContain('Notion');
        expect(row.text()).toContain(t('Connectors.conn.custom_app'));
        expect(row.text()).not.toContain('6b115651');
        expect(row.text()).not.toContain('default');
    });

    it('reads a custom app with no name as "Custom app"', async () => {
        const wrapper = await open({ connections: [rowOf({ connectionId: 'c3', provider: CUSTOM, products: [], scopes: [] })] });
        expect(wrapper.find('[data-test="ac-row-c3"]').text()).toContain(t('Connectors.conn.custom_app'));
        expect(wrapper.find('[data-test="ac-row-c3"]').text()).not.toContain('6b115651');
    });

    it('lists each member once with their apps under them, and folds long scope addresses into a short list', async () => {
        const wrapper = await open({ connections: [
            rowOf({ connectionId: 'c1', provider: 'google', scopes: ['https://www.googleapis.com/auth/calendar.events.readonly', 'openid'] }),
            rowOf({ connectionId: 'c4', provider: 'canva', products: ['designs'], scopes: [] }),
        ] });
        const groups = wrapper.findAll('[data-test^="ac-member-"]');
        expect(groups).toHaveLength(1);
        expect(groups[0].findAll('[data-test^="ac-row-"]').map((row) => row.attributes('data-test'))).toEqual(['ac-row-c4', 'ac-row-c1']);
        const scopes = wrapper.find('[data-test="ac-row-c1"] details');
        expect(scopes.find('summary').text()).toBe(t('Connectors.conn.scopes_count', 2));
        expect(scopes.text()).toContain('calendar.events.readonly');
        expect(scopes.text()).not.toContain('https://');
    });
});
