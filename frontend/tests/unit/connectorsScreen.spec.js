import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOMWrapper, config, flushPromises, mount } from '@vue/test-utils';

const { apiRequest, route, router, goToConsent } = vi.hoisted(() => ({
    apiRequest: vi.fn(),
    route: { query: {}, params: { cid: 'c1' } },
    router: { replace: vi.fn() },
    goToConsent: vi.fn(),
}));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/views/Integrations/connectorApi', async (original) => ({ ...(await original()), goToConsent }));

import ConnectorsTab from '@/views/Integrations/ConnectorsTab.vue';
import {
    ALL_CATEGORIES, asksBeforeConnect, categoryOf, connectorRows, filterBrowse, groupTools, initialsOf, needsAttention, PERMISSIONS, sortMine,
} from '@/views/Integrations/connectorCatalog';
import en from '@/locales/en.js';

const i18n = config.global.plugins[0];
i18n.global.setLocaleMessage('en', en);
const t = i18n.global.t;

const BASE = '/api/v2/connectors';
const TOKEN = 'ghp_a-secret-the-page-must-never-show';
const ok = (data) => Promise.resolve({ data: { status: true, data } });
const refused = (statusText, code) => Promise.resolve({ data: { status: false, statusText, code } });

const connection = (provider, over = {}) => ({
    provider, connectionId: `conn-${provider}`, connected: true, status: 'connected', account: { label: `maya@${provider}.test` },
    signIn: 'registered_app', products: [], scopes: [], toolPermissions: [], connectedAt: '2026-11-01T09:00:00.000Z', lastUsedAt: null, ...over,
});

const LIST = {
    providers: [
        { provider: 'google', products: ['calendar', 'meet', 'drive'], signIn: ['oauth'] },
        { provider: 'github', products: ['repos'], signIn: ['oauth', 'token'] },
        { provider: 'notion', products: ['workspace'], signIn: ['oauth'] },
        { provider: 'slack', products: ['messages'], signIn: ['oauth'] },
        { provider: 'hubspot', products: ['crm'], signIn: ['oauth'] },
    ],
    connections: [
        connection('google', { products: ['calendar'] }),
        connection('slack', { status: 'broken' }),
        { provider: 'github', connectionId: null, connected: false },
    ],
    unavailable: [{ provider: 'canva' }],
};

const tool = (key, label, access, over = {}) => ({ key, tool: key, live: false, label, usable: true, access, permission: access === 'read' ? 'allow' : 'approval', changed: false, gone: false, on: true, ...over });
const GOOGLE_TOOLS = [
    tool('google.calendar.events.list', 'Connectors.tool.googleCalendarEventsList', 'read'),
    tool('google.calendar.events.create', 'Connectors.tool.googleCalendarEventsCreate', 'write'),
    tool('google.drive.files.read', 'Connectors.tool.googleDriveFilesRead', 'read', { on: false }),
];
const listing = (tools, status = 'ok') => ok({ provider: 'google', connectionId: 'conn-google', status, tools });

const serve = (answers = {}) => {
    apiRequest.mockImplementation((method, url, body) => {
        const key = `${method} ${url.slice(BASE.length)}`;
        if (answers[key]) return answers[key](body);
        if (key === 'get ') return ok(LIST);
        if (key === 'get /connections/conn-google/tools') return listing(GOOGLE_TOOLS);
        if (key === 'get /servers') return ok({ servers: [], mayAdd: false });
        return Promise.reject(new Error(`unexpected ${method} ${url}`));
    });
};

const mounted = [];

/* The dialog and the panel teleport to <body>, so the page is read there; the component answers for its events. */
const open = async ({ props = {}, query = {}, answers = {} } = {}) => {
    route.query = query;
    serve(answers);
    const component = mount(ConnectorsTab, { props: { available: true, ...props }, global: { mocks: { $t: t }, stubs: { RouterLink: { props: ['to'], template: '<a :data-to="to.name"><slot /></a>' } } }, attachTo: document.body });
    mounted.push(component);
    await flushPromises();
    const page = () => new DOMWrapper(document.body);
    return {
        find: (selector) => page().find(selector),
        findAll: (selector) => page().findAll(selector),
        html: () => document.body.innerHTML,
        emitted: (name) => component.emitted(name),
        unmount: () => { mounted.splice(mounted.indexOf(component), 1); component.unmount(); },
    };
};

const callsTo = (method) => apiRequest.mock.calls.filter(([m]) => m === method).map(([, url, body]) => [url.slice(BASE.length), body]);
const cardNames = (wrapper) => wrapper.findAll('.cx-card__name').map((node) => node.text());

beforeEach(() => {
    apiRequest.mockReset();
    router.replace.mockReset();
    router.replace.mockResolvedValue(undefined);
    goToConsent.mockReset();
});

afterEach(() => {
    mounted.splice(0).forEach((component) => component.unmount());
    document.body.innerHTML = '';
});

describe('sorting and filtering the connectors', () => {
    const rows = connectorRows(LIST);
    const name = (id) => ({ google: 'Google', slack: 'Slack', github: 'GitHub', notion: 'Notion', hubspot: 'HubSpot', canva: 'Canva' }[id]);

    it('splits what the person holds from what they can still connect', () => {
        expect(rows.mine.map((row) => row.provider)).toEqual(['google', 'slack']);
        expect(rows.browse.map((row) => row.provider)).toEqual(['github', 'notion', 'hubspot']);
        expect(rows.unavailable).toEqual([{ provider: 'canva' }]);
    });

    it('puts a connection that needs attention first', () => {
        expect(sortMine(rows.mine, name).map((row) => row.provider)).toEqual(['slack', 'google']);
        expect(needsAttention(rows.mine.find((row) => row.provider === 'slack'))).toBe(true);
        expect(needsAttention({ connection: connection('x', { status: 'reauth_required' }) })).toBe(true);
        expect(needsAttention({ connection: connection('x') })).toBe(false);
    });

    it('filters by the words on the card and by category', () => {
        const words = (row) => [name(row.provider), categoryOf(row.provider)];
        expect(filterBrowse(rows.browse, { query: 'hub' }, words).map((row) => row.provider)).toEqual(['github', 'hubspot']);
        expect(filterBrowse(rows.browse, { query: '  NOTION ' }, words).map((row) => row.provider)).toEqual(['notion']);
        expect(filterBrowse(rows.browse, { category: 'sales' }, words).map((row) => row.provider)).toEqual(['hubspot']);
        expect(filterBrowse(rows.browse, { category: ALL_CATEGORIES }, words)).toHaveLength(3);
        expect(categoryOf('a-provider-added-later')).toBe('other');
    });

    it('asks first only for products to pick or a token to paste', () => {
        expect(asksBeforeConnect({ products: ['calendar', 'meet'], signIn: ['oauth'] })).toBe(true);
        expect(asksBeforeConnect({ products: ['repos'], signIn: ['token'] })).toBe(true);
        expect(asksBeforeConnect({ products: ['workspace'], signIn: ['oauth'] })).toBe(false);
    });

    it('offers the four levels in order, and groups tools into read, write and no longer offered', () => {
        expect(PERMISSIONS).toEqual(['allow', 'chat', 'approval', 'blocked']);
        const gone = { key: 'x.gone', access: 'read', gone: true };
        expect(groupTools([GOOGLE_TOOLS[0], GOOGLE_TOOLS[1], gone])).toEqual({ read: [GOOGLE_TOOLS[0]], write: [GOOGLE_TOOLS[1]], gone: [gone] });
    });

    it('draws initials for an app with no logo', () => {
        expect(initialsOf('Wispr Flow')).toBe('WF');
        expect(initialsOf('Notion')).toBe('N');
        expect(initialsOf('')).toBe('?');
    });
});

describe('your connectors', () => {
    it('lists the person\'s own connections, the one needing attention first with Reconnect', async () => {
        const wrapper = await open();
        const rows = wrapper.findAll('.cx-row');
        expect(rows.map((row) => row.attributes('data-test'))).toEqual(['cx-mine-slack', 'cx-mine-google']);
        expect(rows[0].find('[data-test="cx-reconnect-slack"]').exists()).toBe(true);
        expect(rows[0].text()).toContain(t('Connectors.conn.status_broken'));
        expect(rows[1].find('[data-test="cx-reconnect-google"]').exists()).toBe(false);
        expect(rows[1].find('[data-test="cx-account"]').text()).toBe('maya@google.test');
        expect(rows[1].text()).toContain(t('Connectors.conn.never_used'));
    });

    it('reconnects a single-product app straight through its sign-in', async () => {
        const wrapper = await open({ answers: { 'post /slack/connect': () => ok({ url: 'https://slack.test/consent' }) } });
        await wrapper.find('[data-test="cx-reconnect-slack"]').trigger('click');
        await flushPromises();
        expect(callsTo('post')).toEqual([['/slack/connect', { products: ['messages'] }]]);
        expect(goToConsent).toHaveBeenCalledWith('https://slack.test/consent');
    });

    it('finishes a sign-in that came back, under this session, and takes the keys out of the address', async () => {
        const wrapper = await open({
            query: { connector: 'notion', state: 'the-state', code: 'the-code', tab: 'connectors' },
            answers: { 'post /notion/complete': () => ok(connection('notion')) },
        });
        expect(callsTo('post')).toEqual([['/notion/complete', { state: 'the-state', code: 'the-code' }]]);
        expect(router.replace).toHaveBeenCalledWith({ query: { tab: 'connectors' } });
        expect(wrapper.find('[data-test="cx-notice"]').text()).toBe(t('Connectors.conn.return_ok', { provider: 'Notion' }));
        expect(wrapper.html()).not.toContain('the-code');
    });

    it.each(['access_denied', 'consent_required'])('names the admin route when the provider answers %s', async (reason) => {
        const wrapper = await open({ query: { connector: 'outlook', result: 'error', reason, tab: 'connectors' } });
        expect(callsTo('post')).toEqual([]);
        expect(router.replace).toHaveBeenCalledWith({ query: { tab: 'connectors' } });
        expect(wrapper.find('[data-test="cx-notice"]').text()).toBe(t('Connectors.conn.return_consent', { provider: 'Outlook' }));
    });
});

describe('browse', () => {
    it('shows every app not yet connected, with its line and category, and one this install cannot sign in to', async () => {
        const wrapper = await open();
        expect(cardNames(wrapper)).toEqual(['Canva', 'GitHub', 'HubSpot', 'Notion']);
        const github = wrapper.find('[data-test="cx-card-github"]');
        expect(github.text()).toContain(t('Connectors.catalog.github_line'));
        expect(github.text()).toContain(t('Connectors.catalog.category_development'));
    });

    it('narrows the cards by search and by category', async () => {
        const wrapper = await open();
        await wrapper.find('[data-test="cx-search"]').setValue('pull request');
        expect(cardNames(wrapper)).toEqual(['GitHub']);
        await wrapper.find('[data-test="cx-search"]').setValue('');
        await wrapper.find('[data-test="cx-category"]').setValue('sales');
        expect(cardNames(wrapper)).toEqual(['HubSpot']);
        await wrapper.find('[data-test="cx-search"]').setValue('nothing like this');
        expect(wrapper.find('[data-test="cx-browse-none"]').exists()).toBe(true);
    });

    it('tells a member their admin has to set an app up, and sends an admin to the Workspace tab', async () => {
        const member = await open();
        expect(member.find('[data-test="cx-why-canva"]').text()).toBe(t('Connectors.screen.setup_member', { provider: 'Canva' }));
        expect(member.find('[data-test="cx-setup-canva"]').exists()).toBe(false);
        expect(member.find('[data-test="cx-connect-canva"]').exists()).toBe(false);
        member.unmount();

        const admin = await open({ props: { privileged: true } });
        await admin.find('[data-test="cx-setup-canva"]').trigger('click');
        expect(admin.emitted('open-workspace')).toHaveLength(1);
    });

    it('goes straight to the sign-in of an app with nothing to pick', async () => {
        const wrapper = await open({ answers: { 'post /notion/connect': () => ok({ url: 'https://notion.test/consent' }) } });
        await wrapper.find('[data-test="cx-connect-notion"]').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-test="cx-signin"]').exists()).toBe(false);
        expect(callsTo('post')).toEqual([['/notion/connect', { products: ['workspace'] }]]);
        expect(goToConsent).toHaveBeenCalledWith('https://notion.test/consent');
    });

    it('shows the server\'s refusal on the card', async () => {
        const wrapper = await open({ answers: { 'post /hubspot/connect': () => refused('Your role cannot connect apps for AI.') } });
        await wrapper.find('[data-test="cx-connect-hubspot"]').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-test="cx-card-hubspot"] [role="alert"]').text()).toBe('Your role cannot connect apps for AI.');
        expect(goToConsent).not.toHaveBeenCalled();
    });

    it('offers nothing to connect, and calls nothing, while the server registers no connector', async () => {
        const wrapper = await open({ props: { available: false } });
        expect(apiRequest).not.toHaveBeenCalled();
        expect(wrapper.find('[data-test="cx-off"]').exists()).toBe(true);
    });

    it("says it holds each person's own accounts and points to Integrations for workspace-wide apps", async () => {
        const note = (await open()).find('[data-test="cx-integrations-note"]');
        expect(note.text()).toContain(t('Connectors.screen.integrations_note'));
        expect(note.find('a').attributes('data-to')).toBe('IntegrationsHub');
    });

    it('says nothing can be connected yet, and calls nothing, for a guest', async () => {
        const wrapper = await open({ props: { guest: true } });
        expect(wrapper.find('[data-test="cx-guest"]').exists()).toBe(true);
        expect(apiRequest).not.toHaveBeenCalled();
    });

    it('shows the add-custom button only to someone who may add custom apps, and opens the add dialog', async () => {
        const member = await open({ props: { privileged: true } });
        expect(member.find('[data-test="cx-add-custom"]').exists()).toBe(false);
        expect(member.find('[data-test="custom-servers"]').exists()).toBe(false);
        member.unmount();
        const adder = await open({ answers: { 'get /servers': () => ok({ servers: [], mayAdd: true }) } });
        expect(adder.find('[data-test="csv-add"]').exists()).toBe(false);
        await adder.find('[data-test="cx-add-custom"]').trigger('click');
        expect(adder.find('[data-test="add-custom-connector"]').exists()).toBe(true);
    });

    it("leaves a workspace's custom apps off the catalog, for their own card to list", async () => {
        const custom = { provider: 'custom_6f01', products: ['server'], signIn: ['token'], custom: true, name: 'Team notes' };
        const wrapper = await open({ answers: { 'get ': () => ok({ ...LIST, providers: [...LIST.providers, custom] }) } });
        expect(wrapper.find('[data-test="cx-connect-custom_6f01"]').exists()).toBe(false);
        expect(connectorRows({ providers: [custom] }).browse).toEqual([]);
    });
});

describe('the sign-in dialog', () => {
    it('ticks Google\'s products and sends only the ones left ticked', async () => {
        const wrapper = await open({
            answers: {
                'get ': () => ok({ ...LIST, connections: [] }),
                'post /google/connect': () => ok({ url: 'https://accounts.google.test/consent' }),
            },
        });
        await wrapper.find('[data-test="cx-connect-google"]').trigger('click');
        const dialog = wrapper.find('[data-test="cx-signin"]');
        expect(dialog.exists()).toBe(true);
        await dialog.find('[data-test="cx-signin-product-meet"]').setValue(false);
        await dialog.find('[data-test="cx-signin-oauth"]').trigger('click');
        await flushPromises();
        expect(callsTo('post')).toEqual([['/google/connect', { products: ['calendar', 'drive'] }]]);
        expect(goToConsent).toHaveBeenCalledWith('https://accounts.google.test/consent');
    });

    it('offers both ways for an app that takes a token, posts the token and never shows it again', async () => {
        let listed = 0;
        const wrapper = await open({
            answers: {
                'get ': () => { listed += 1; return ok(LIST); },
                'post /github/token': () => ok(connection('github', { signIn: 'personal_token' })),
            },
        });
        await wrapper.find('[data-test="cx-connect-github"]').trigger('click');
        const dialog = wrapper.find('[data-test="cx-signin"]');
        expect(dialog.find('[data-test="cx-signin-oauth"]').exists()).toBe(true);
        const field = dialog.find('[data-test="cx-signin-token"]');
        expect(field.attributes('type')).toBe('password');
        expect(dialog.text()).toContain(t('Connectors.catalog.github_token_help'));

        await field.setValue(`  ${TOKEN}  `);
        await dialog.find('[data-test="cx-signin-token-form"]').trigger('submit');
        await flushPromises();

        expect(callsTo('post')).toEqual([['/github/token', { token: TOKEN }]]);
        expect(wrapper.find('[data-test="cx-signin"]').exists()).toBe(false);
        expect(wrapper.html()).not.toContain(TOKEN);
        expect(listed).toBe(2);
        expect(wrapper.find('[data-test="cx-notice"]').text()).toBe(t('Connectors.conn.return_ok', { provider: 'GitHub' }));
    });

    it('empties the field when the app refuses the token, and says why', async () => {
        const wrapper = await open({ answers: { 'post /github/token': () => refused('GitHub did not accept that token.', 'token_refused') } });
        await wrapper.find('[data-test="cx-connect-github"]').trigger('click');
        const field = wrapper.find('[data-test="cx-signin-token"]');
        await field.setValue(TOKEN);
        await wrapper.find('[data-test="cx-signin-token-form"]').trigger('submit');
        await flushPromises();
        expect(field.element.isConnected).toBe(true);
        expect(field.element.value).toBe('');
        expect(wrapper.find('[data-test="cx-signin-error"]').text()).toBe('GitHub did not accept that token.');
        expect(wrapper.html()).not.toContain(TOKEN);
    });

    it('closes on Escape', async () => {
        const wrapper = await open();
        await wrapper.find('[data-test="cx-connect-github"]').trigger('click');
        await wrapper.find('[data-test="cx-signin"]').trigger('keydown', { key: 'Escape' });
        expect(wrapper.find('[data-test="cx-signin"]').exists()).toBe(false);
    });
});

describe('the connector detail panel', () => {
    const openGoogle = async (answers = {}) => {
        const wrapper = await open({ answers });
        await wrapper.find('[data-test="cx-open-google"]').trigger('click');
        await flushPromises();
        return wrapper;
    };

    it('shows the account, the products and each tool under Read or Write with its four levels', async () => {
        const panel = (await openGoogle()).find('[data-test="cx-detail"]');
        expect(panel.find('[data-test="cx-detail-account"]').text()).toBe('maya@google.test');
        expect(panel.find('[data-test="cx-detail-product-calendar"]').element.checked).toBe(true);
        expect(panel.find('[data-test="cx-detail-product-meet"]').element.checked).toBe(false);
        expect(panel.find('[data-test="cx-tools-write"]').find('[data-test="cx-tool-google.calendar.events.create"]').text()).toContain(t('Connectors.tool.googleCalendarEventsCreate'));
        expect(panel.find('[data-test="cx-tools-read"]').find('[data-test="cx-tool-google.calendar.events.list"]').exists()).toBe(true);
        const level = panel.find('[data-test="cx-tool-permission-google.calendar.events.create"]');
        expect(level.findAll('option').map((option) => option.attributes('value'))).toEqual(['allow', 'chat', 'approval', 'blocked']);
        expect(level.element.value).toBe('approval');
        expect(panel.find('[data-test="cx-tool-permission-google.calendar.events.list"]').element.value).toBe('allow');
    });

    it('saves one tool\'s level for the person\'s own use, and shows what the server kept', async () => {
        const sent = [];
        const wrapper = await openGoogle({
            'put /connections/conn-google/tools/google.calendar.events.create': (body) => { sent.push(body); return ok({ ...GOOGLE_TOOLS[1], permission: body.permission }); },
        });
        const level = () => wrapper.find('[data-test="cx-tool-permission-google.calendar.events.create"]');
        await level().setValue('blocked');
        await flushPromises();
        await level().setValue('chat');
        await flushPromises();
        expect(sent).toEqual([{ permission: 'blocked' }, { permission: 'chat' }]);
        expect(level().element.value).toBe('chat');
        expect(wrapper.find('[data-test="cx-tool-permission-google.calendar.events.list"]').element.value).toBe('allow');
    });

    it('marks a tool this install has not switched on', async () => {
        const wrapper = await openGoogle();
        expect(wrapper.find('[data-test="cx-tool-unavailable-google.drive.files.read"]').exists()).toBe(true);
        expect(wrapper.find('[data-test="cx-tool-unavailable-google.calendar.events.list"]').exists()).toBe(false);
    });

    it('disconnects only after the person confirms, then closes and says so', async () => {
        const wrapper = await openGoogle({ 'delete /connections/conn-google': () => ok({ connected: false }) });
        await wrapper.find('[data-test="cx-detail-disconnect"]').trigger('click');
        expect(callsTo('delete')).toEqual([]);
        await wrapper.find('[data-test="cx-detail-disconnect-confirm"]').trigger('click');
        await flushPromises();
        expect(callsTo('delete')).toEqual([['/connections/conn-google', undefined]]);
        expect(wrapper.find('[data-test="cx-detail"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="cx-notice"]').text()).toBe(t('Connectors.screen.disconnected', { provider: 'Google' }));
    });

    it('closes on Escape', async () => {
        const wrapper = await openGoogle();
        await wrapper.find('[data-test="cx-detail"]').trigger('keydown', { key: 'Escape' });
        expect(wrapper.find('[data-test="cx-detail"]').exists()).toBe(false);
    });

    it('shows a tool the app changed and clears the warning when its owner has looked at it', async () => {
        const looked = [];
        const changed = tool('notesmcp.search_notes', '', 'read', { live: true, changed: true });
        const wrapper = await openGoogle({
            'get /connections/conn-google/tools': () => listing([changed]),
            'put /connections/conn-google/tools/notesmcp.search_notes': (body) => { looked.push(body); return ok({ ...changed, changed: false }); },
        });
        expect(wrapper.find('[data-test="cx-tool-changed-notesmcp.search_notes"]').exists()).toBe(true);
        await wrapper.find('[data-test="cx-tool-looked-notesmcp.search_notes"]').trigger('click');
        await flushPromises();
        expect(looked).toEqual([{ lookedAt: true }]);
        expect(wrapper.find('[data-test="cx-tool-changed-notesmcp.search_notes"]').exists()).toBe(false);
    });

    it('lists a tool the app no longer offers apart, with no level to set', async () => {
        const wrapper = await openGoogle({ 'get /connections/conn-google/tools': () => listing([GOOGLE_TOOLS[0], tool('google.old.tool', '', 'read', { gone: true })]) });
        const gone = wrapper.find('[data-test="cx-tools-gone"]');
        expect(gone.find('[data-test="cx-tool-google.old.tool"]').exists()).toBe(true);
        expect(wrapper.find('[data-test="cx-tool-permission-google.old.tool"]').exists()).toBe(false);
    });

    it('says an app that did not answer is unreachable, not that it has no tools, and tries again', async () => {
        let asked = 0;
        const wrapper = await openGoogle({ 'get /connections/conn-google/tools': () => { asked += 1; return asked === 1 ? listing([], 'unreachable') : listing(GOOGLE_TOOLS); } });
        const problem = wrapper.find('[data-test="cx-detail-tools-problem"]');
        expect(problem.text()).toContain(t('Connectors.detail.list_unreachable', { provider: 'Google' }));
        expect(problem.text()).not.toContain(t('Connectors.detail.tools_none'));
        await wrapper.find('[data-test="cx-detail-tools-retry"]').trigger('click');
        await flushPromises();
        expect(asked).toBe(2);
        expect(wrapper.find('[data-test="cx-tool-google.calendar.events.list"]').exists()).toBe(true);
    });

    it('asks no admin route for the tools of a person\'s own connection', async () => {
        await openGoogle();
        expect(apiRequest.mock.calls.some(([, url]) => url.includes('/admin/'))).toBe(false);
    });
});
