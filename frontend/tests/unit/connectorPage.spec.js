import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOMWrapper, config, flushPromises, mount } from '@vue/test-utils';

const { apiRequest, route, router, goToConsent } = vi.hoisted(() => ({
    apiRequest: vi.fn(),
    router: { push: vi.fn() },
    route: { query: {}, params: { cid: 'c1', provider: 'google' } },
    goToConsent: vi.fn(),
}));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'settings/companyUserDetail': { roleType: 3 } } }) }));
vi.mock('@/views/Ai/AiSidebar.vue', () => ({ default: { name: 'AiSidebar', render: () => null } }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/views/Integrations/connectorApi', async (original) => ({ ...(await original()), goToConsent }));

import ConnectorPage from '@/views/Integrations/ConnectorPage.vue';
import en from '@/locales/en.js';
import { forgetConnectors } from '@/views/Integrations/connectorCache';

const i18n = config.global.plugins[0];
i18n.global.setLocaleMessage('en', en);
const t = i18n.global.t;

const BASE = '/api/v2/connectors';
const ok = (data) => Promise.resolve({ data: { status: true, data } });

const tool = (key, label, access, over = {}) => ({ key, tool: key, live: false, label, usable: true, access, permission: access === 'read' ? 'allow' : 'approval', changed: false, gone: false, on: true, ...over });
const TOOLS = [
    tool('google.calendar.events.list', 'Connectors.tool.googleCalendarEventsList', 'read', { description: 'The coming events of the primary calendar.' }),
    tool('google.calendar.events.create', 'Connectors.tool.googleCalendarEventsCreate', 'write'),
    tool('google.drive.files.read', 'Connectors.tool.googleDriveFilesRead', 'read', { on: false }),
];

const CONNECTED = {
    connectionId: 'conn-google', connected: true, status: 'connected', account: { label: 'maya@google.test' },
    signIn: 'registered_app', products: ['calendar'], connectedAt: '2026-11-01T09:00:00.000Z', lastUsedAt: null,
};
const detail = (over = {}) => ({
    provider: 'google', name: 'Google', custom: false, offered: true, source: { url: '', hosts: ['www.googleapis.com'] },
    signIn: ['oauth'], products: ['calendar', 'meet', 'drive'], connection: CONNECTED,
    allowed: { setting: 'allow', may: true }, toolsFrom: 'catalog', tools: TOOLS, ...over,
});
const NOT_CONNECTED = detail({ connection: { connected: false, connectionId: null, products: [] } });

const listing = (tools, status = 'ok') => ok({ provider: 'google', connectionId: 'conn-google', status, tools });
const mounted = [];

const open = async ({ page = detail(), answers = {} } = {}) => {
    route.params = { cid: 'c1', provider: page.provider };
    apiRequest.mockImplementation((method, url, body) => {
        const key = `${method} ${url.slice(BASE.length)}`;
        if (answers[key]) return answers[key](body);
        if (key === `get /catalog/${page.provider}`) return ok(page);
        if (key === 'get /connections/conn-google/tools') return listing(TOOLS);
        return Promise.reject(new Error(`unexpected ${method} ${url}`));
    });
    mounted.push(mount(ConnectorPage, { global: { mocks: { $t: t }, stubs: { RouterLink: { props: ['to'], template: '<a><slot /></a>' } } }, attachTo: document.body }));
    await flushPromises();
    return new DOMWrapper(document.body);
};

const permissions = (page) => page.find('[data-test="cx-page-tab-permissions"]').trigger('click');
const toolMenu = (page, key) => page.find(`[data-test="cx-tool-permission-${key}"], [data-test="cx-tool-level-${key}"]`);
const pressed = (page, key) => [toolMenu(page, key).attributes('data-value')];

const callsTo = (method) => apiRequest.mock.calls.filter(([m]) => m === method).map(([, url, body]) => [url.slice(BASE.length), body]);

beforeEach(() => {
    forgetConnectors();
    apiRequest.mockReset();
    goToConsent.mockReset();
    window.sessionStorage.clear();
});

afterEach(() => {
    mounted.splice(0).forEach((component) => component.unmount());
    document.body.innerHTML = '';
});

describe('a connector\'s page before connecting', () => {
    it('shows the app, where it sends data, the role setting and its tools with fixed levels', async () => {
        const page = await open({ page: NOT_CONNECTED });
        expect(page.find('[data-test="cx-page-name"]').text()).toBe('Google');
        expect(page.find('[data-test="cx-page-host"]').text()).toBe('www.googleapis.com');
        expect(page.find('[data-test="cx-page-role"]').text()).toBe(t('Connectors.policy.setting_allow'));
        expect(page.find('[data-test="cx-overview-write"]').text()).toContain(t('Connectors.tool.googleCalendarEventsCreate'));
        await permissions(page);
        expect(pressed(page, 'google.calendar.events.create')).toEqual(['approval']);
        expect(toolMenu(page, 'google.calendar.events.create').element.disabled).toBe(true);
        expect(page.find('[data-test="cx-tool-permission-google.calendar.events.create"]').exists()).toBe(false);
        expect(page.find('[data-test="cx-tool-google.calendar.events.list"]').text()).toContain('The coming events');
        expect(apiRequest.mock.calls.some(([, url]) => url.includes('/connections/'))).toBe(false);
    });

    it('asks for products first, and remembers to come back', async () => {
        const page = await open({ page: NOT_CONNECTED });
        expect(page.find('[data-test="cx-page-more"]').exists()).toBe(false);
        await page.find('[data-test="cx-page-add"]').trigger('click');
        expect(page.find('[data-test="cx-signin"]').exists()).toBe(true);
        expect(window.sessionStorage.getItem('ah.connector.return')).toBe('google');
    });

    it.each([
        [{ setting: 'block', may: false }, 'cx-page-blocked'],
        [{ setting: 'approval', may: false, request: 'pending' }, 'cx-page-requested'],
        [{ setting: 'approval', may: false, request: '' }, 'cx-page-request'],
    ])('offers no Connect to a role that may not yet connect (%o)', async (allowed, shown) => {
        const page = await open({ page: { ...NOT_CONNECTED, allowed } });
        expect(page.find(`[data-test="${shown}"]`).exists()).toBe(true);
        expect(page.find('[data-test="cx-page-add"]').exists()).toBe(false);
    });

    it('says an MCP app lists its tools only once connected', async () => {
        const page = await open({ page: { ...NOT_CONNECTED, provider: 'notion', name: 'Notion', toolsFrom: 'connection', tools: [], source: { url: 'https://mcp.notion.com/mcp', hosts: [] } } });
        expect(page.find('[data-test="cx-page-address"]').text()).toBe('https://mcp.notion.com/mcp');
        await permissions(page);
        expect(page.find('[data-test="cx-tools-connect-first"]').text()).toBe(t('Connectors.detail.list_not_connected', { provider: 'Notion' }));
    });

    it('shows a custom app\'s tools read only until it is connected', async () => {
        const page = await open({ page: detail({ connection: { connected: false, connectionId: null, products: [] }, provider: 'custom_6f01', name: 'Team notes', custom: true, toolsFrom: 'reviewed', products: ['server'], tools: [tool('custom_6f01.search', '', 'read', { tool: 'Search team notes' })] }) });
        expect(page.find('[data-test="cx-page-source"]').text()).toBe(t('Connectors.page.source_custom'));
        await permissions(page);
        expect(page.find('[data-test="cx-tool-level-custom_6f01.search"]').exists()).toBe(true);
        expect(page.find('[data-test="cx-tools-note"]').text()).toBe(t('Connectors.page.reviewed_note'));
        expect(apiRequest.mock.calls.some(([, url]) => url.includes('/connections/'))).toBe(false);
    });
});

describe('a connector\'s page once connected', () => {
    it('shows the account, the products and each tool under Read or Write with its four levels', async () => {
        const page = await open();
        expect(page.find('[data-test="cx-page-account"]').text()).toBe('maya@google.test');
        expect(page.find('[data-test="cx-page-product-calendar"]').element.checked).toBe(true);
        expect(page.find('[data-test="cx-page-product-meet"]').element.checked).toBe(false);
        expect(page.find('[data-test="cx-page-added"]').exists()).toBe(true);
        await permissions(page);
        expect(page.find('[data-test="cx-tools-read"]').find('[data-test="cx-tool-google.calendar.events.list"]').exists()).toBe(true);
        await toolMenu(page, 'google.calendar.events.create').trigger('click');
        const options = page.findAll('[role="menuitemradio"]');
        expect(options.map((option) => option.attributes('data-value'))).toEqual(['allow', 'approval', 'blocked']);
        expect(options.map((option) => option.text())).toEqual(['allow', 'approval', 'blocked'].map((x) => t(`Connectors.detail.permission_${x}`)));
        expect(pressed(page, 'google.calendar.events.create')).toEqual(['approval']);
        expect(page.find('[data-test="cx-tool-unavailable-google.drive.files.read"]').exists()).toBe(true);
    });

    it('saves one tool\'s level and shows what the server kept', async () => {
        const sent = [];
        const page = await open({ answers: { 'put /connections/conn-google/tools/google.calendar.events.create': (body) => { sent.push(body); return ok({ ...TOOLS[1], permission: body.permission }); } } });
        await permissions(page);
        await toolMenu(page, 'google.calendar.events.create').trigger('click');
        await page.find('[data-test="cx-tool-permission-google.calendar.events.create-blocked"]').trigger('click');
        await flushPromises();
        expect(sent).toEqual([{ permission: 'blocked' }]);
        expect(pressed(page, 'google.calendar.events.create')).toEqual(['blocked']);
    });

    it('sets a whole group at once', async () => {
        const sent = [];
        const reads = ['google.calendar.events.list', 'google.drive.files.read'];
        const page = await open({ answers: { 'put /connections/conn-google/tools': (body) => { sent.push(body); return ok({ tools: reads.map((key) => ({ key, permission: body.permission })) }); } } });
        await permissions(page);
        await page.find('[data-test="cx-group-permission-read"]').trigger('click');
        await page.find('[data-test="cx-group-permission-read-blocked"]').trigger('click');
        await flushPromises();
        expect(sent).toEqual([{ keys: reads, permission: 'blocked' }]);
        expect(pressed(page, 'google.drive.files.read')).toEqual(['blocked']);
    });

    it('shows Custom for a group set tool by tool, and saves nothing when Custom is chosen', async () => {
        const page = await open();
        await permissions(page);
        const group = () => page.find('[data-test="cx-group-permission-read"]');
        expect(group().attributes('data-value')).toBe('allow');
        await group().trigger('click');
        const options = page.findAll('[role="menuitemradio"]');
        expect(options.map((option) => option.attributes('data-value'))).toEqual(['allow', 'approval', 'blocked', 'custom']);
        await page.find('[data-test="cx-group-permission-read-custom"]').trigger('click');
        await flushPromises();
        expect(group().attributes('data-value')).toBe('custom');
        expect(group().text()).toBe(t('Connectors.page.mix'));
        expect(callsTo('put')).toEqual([]);
    });

    it('disconnects only after the person confirms', async () => {
        const page = await open({ answers: { 'delete /connections/conn-google': () => ok({ connected: false }) } });
        await page.find('[data-test="cx-page-more"]').trigger('click');
        await page.find('[data-test="cx-page-disconnect"]').trigger('click');
        expect(callsTo('delete')).toEqual([]);
        await page.find('[data-test="cx-page-disconnect-confirm"]').trigger('click');
        await flushPromises();
        expect(callsTo('delete')).toEqual([['/connections/conn-google', undefined]]);
        expect(page.find('[data-test="cx-page-notice"]').text()).toBe(t('Connectors.screen.disconnected', { provider: 'Google' }));
    });

    it('removes only the person\'s own connection to a custom app, after confirming', async () => {
        const page = await open({
            page: detail({ provider: 'custom_6f01', name: 'Team notes', custom: true, toolsFrom: 'reviewed', tools: [] }),
            answers: { 'delete /connections/conn-google': () => ok({ connected: false }) },
        });
        await page.find('[data-test="cx-page-more"]').trigger('click');
        await page.find('[data-test="cx-page-remove"]').trigger('click');
        expect(callsTo('delete')).toEqual([]);
        await page.find('[data-test="cx-page-remove-confirm"]').trigger('click');
        await flushPromises();
        expect(callsTo('delete')).toEqual([['/connections/conn-google', undefined]]);
        expect(router.push).toHaveBeenCalledWith({ name: 'AiCustomize', params: { cid: 'c1' } });
    });

    it('clears a changed warning when its owner has looked, and lists a gone tool apart', async () => {
        const changed = tool('notesmcp.search_notes', '', 'read', { live: true, changed: true });
        const looked = [];
        const page = await open({
            answers: {
                'get /connections/conn-google/tools': () => listing([changed, tool('google.old.tool', '', 'read', { gone: true })]),
                'put /connections/conn-google/tools/notesmcp.search_notes': (body) => { looked.push(body); return ok({ ...changed, changed: false }); },
            },
        });
        await permissions(page);
        expect(page.find('[data-test="cx-tools-gone"]').find('[data-test="cx-tool-google.old.tool"]').exists()).toBe(true);
        expect(page.find('[data-test="cx-tool-permission-google.old.tool"]').exists()).toBe(false);
        await page.find('[data-test="cx-tool-looked-notesmcp.search_notes"]').trigger('click');
        await flushPromises();
        expect(looked).toEqual([{ lookedAt: true }]);
        expect(page.find('[data-test="cx-tool-changed-notesmcp.search_notes"]').exists()).toBe(false);
    });

    it.each(['unreachable', 'role_blocked', 'approval_needed'])('says why the tools are not listed (%s), not that there are none', async (status) => {
        const page = await open({ answers: { 'get /connections/conn-google/tools': () => listing([], status) } });
        await permissions(page);
        const problem = page.find('[data-test="cx-tools-problem"]');
        expect(problem.text()).toContain(t(`Connectors.detail.list_${status}`, { provider: 'Google' }));
        expect(problem.text()).not.toContain(t('Connectors.detail.tools_none'));
    });
});
