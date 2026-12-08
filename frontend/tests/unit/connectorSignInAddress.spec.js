import { beforeEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';

const { apiRequest, goToConsent } = vi.hoisted(() => ({ apiRequest: vi.fn(), goToConsent: vi.fn() }));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/views/Integrations/connectorApi', async (original) => ({ ...(await original()), goToConsent }));

import ConnectorSignIn from '@/views/Integrations/ConnectorSignIn.vue';
import en from '@/locales/en.js';

const i18n = config.global.plugins[0];
i18n.global.setLocaleMessage('en', en);

/* Task 126: the sign-in dialog asks for the address of a member's own server, connects a server that needs no
 * sign-in, and sends the address with a pasted key or an OAuth start. */

const posted = () => apiRequest.mock.calls.map(([, url, body]) => [url.replace(/^.*\/connectors/, ''), body]);
const open = (row) => mount(ConnectorSignIn, { props: { row, name: row.name || row.provider }, attachTo: document.body });

beforeEach(() => {
    apiRequest.mockReset();
    goToConsent.mockReset();
    document.body.innerHTML = '';
});

describe('the sign-in dialog for an app with its own address', () => {
    it('connects a no-sign-in app in one step and sends no address when it has none', async () => {
        apiRequest.mockResolvedValue({ data: { status: true, data: { connection: { provider: 'microsoft_learn', connected: true } } } });
        const dialog = open({ provider: 'microsoft_learn', products: ['docs'], signIn: ['none'] });
        await flushPromises();
        expect(document.querySelector('[data-test="cx-signin-oauth"]')).toBeNull();
        document.querySelector('[data-test="cx-signin-none"]').click();
        await flushPromises();
        expect(posted()).toEqual([['/microsoft_learn/connect', { products: ['docs'] }]]);
        expect(dialog.emitted('connected')[0][0]).toMatchObject({ provider: 'microsoft_learn' });
    });

    it('waits for the address, keeps a secret one hidden, and sends it with the connect', async () => {
        apiRequest.mockResolvedValue({ data: { status: true, data: { connection: { provider: 'zoho_mail', connected: true } } } });
        open({ provider: 'zoho_mail', products: ['mail'], signIn: ['none'], vars: [{ name: 'address', kind: 'url', secret: true }] });
        await flushPromises();
        const field = document.querySelector('[data-test="cx-signin-var-address"]');
        const go = document.querySelector('[data-test="cx-signin-none"]');
        expect(field.getAttribute('type')).toBe('password');
        expect(go.disabled).toBe(true);
        field.value = ' https://acme.zohomcp.com/mcp/message?key=k ';
        field.dispatchEvent(new Event('input'));
        await flushPromises();
        expect(go.disabled).toBe(false);
        go.click();
        await flushPromises();
        expect(posted()).toEqual([['/zoho_mail/connect', { products: ['mail'], vars: { address: 'https://acme.zohomcp.com/mcp/message?key=k' } }]]);
    });

    it('offers the site as a choice, keeps the one already held, and sends it with a pasted key', async () => {
        apiRequest.mockResolvedValue({ data: { status: true, data: { provider: 'datadog', connected: true } } });
        open({
            provider: 'datadog', products: ['observability'], signIn: ['token'],
            vars: [{ name: 'site', kind: 'choice', choices: ['datadoghq.com', 'datadoghq.eu'], secret: false }],
            connection: { vars: { site: 'datadoghq.eu' } },
        });
        await flushPromises();
        const site = document.querySelector('[data-test="cx-signin-var-site"]');
        expect(site.value).toBe('datadoghq.eu');
        const token = document.querySelector('[data-test="cx-signin-token"]');
        token.value = 'dd-key';
        token.dispatchEvent(new Event('input'));
        await flushPromises();
        document.querySelector('[data-test="cx-signin-token-form"]').dispatchEvent(new Event('submit'));
        await flushPromises();
        expect(posted()).toEqual([['/datadog/token', { token: 'dd-key', vars: { site: 'datadoghq.eu' } }]]);
    });

    it('sends the organisation with an OAuth start', async () => {
        apiRequest.mockResolvedValue({ data: { status: true, data: { url: 'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize?x=1' } } });
        open({ provider: 'azure_devops', products: ['devops'], signIn: ['oauth'], vars: [{ name: 'organization', kind: 'text', secret: false }] });
        await flushPromises();
        const org = document.querySelector('[data-test="cx-signin-var-organization"]');
        org.value = 'contoso';
        org.dispatchEvent(new Event('input'));
        await flushPromises();
        document.querySelector('[data-test="cx-signin-oauth"]').click();
        await flushPromises();
        expect(posted()).toEqual([['/azure_devops/connect', { products: ['devops'], vars: { organization: 'contoso' } }]]);
        expect(goToConsent).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/login\.microsoftonline\.com\//), 'azure_devops');
    });
});
