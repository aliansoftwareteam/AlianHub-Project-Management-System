/* Task 116: a member's request to connect an app reaches the admins' Inbox, where an admin approves or declines it,
   and the member is told the answer there. Lines come from i18n, never from the stored English message. */
import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import fs from 'fs';
import path from 'path';
import { renderNotice } from '@/views/Inbox/renderNotice';
import en from '@/locales/en';

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } });
const t = i18n.global.t;
const passThrough = () => 'stored text was used';
const line = (changeType, changeData) => renderNotice({ changeType, key: changeType, message: 'stored', changeData }, { t, changeText: passThrough });

describe('the Inbox lines of a connect request', () => {
    it('tells an admin which app the member asks for, after the member\'s name', () => {
        expect(line('connector_connect_request', { name: 'Notion', requestId: 'a'.repeat(24) })).toBe(t('Inbox.connector_connect_request', { name: 'Notion' }));
        expect(line('connector_connect_request', { name: 'Notion' })).toMatch(/^asks to connect Notion/);
    });

    it('tells the member whether an admin approved or declined it', () => {
        expect(line('connector_connect_decided', { name: 'Notion', status: 'approved' })).toBe(t('Inbox.connector_connect_approved', { name: 'Notion' }));
        expect(line('connector_connect_decided', { name: 'Notion', status: 'declined' })).toBe(t('Inbox.connector_connect_declined', { name: 'Notion' }));
    });

    it('tells an admin a member added a custom app that waits, and tells the member the answer', () => {
        expect(line('connector_custom_app_request', { serverId: 'b'.repeat(24), name: 'Team notes' })).toBe(t('Inbox.connector_custom_app_request', { name: 'Team notes' }));
        expect(line('connector_custom_app_decided', { name: 'Team notes', status: 'approved' })).toBe(t('Inbox.connector_custom_app_approved', { name: 'Team notes' }));
        expect(line('connector_custom_app_decided', { name: 'Team notes', status: 'declined' })).toBe(t('Inbox.connector_custom_app_declined', { name: 'Team notes' }));
    });

    it('renders an app name carrying markup as text', () => {
        expect(line('connector_connect_request', { name: '<img src=x onerror=alert(1)>' })).not.toContain('<img');
    });
});

describe('the Inbox row of a connect request', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '../../src/views/Inbox/Inbox.vue'), 'utf8');

    it('offers Approve and Decline while it waits, answering through the connect-request route', () => {
        expect(source).toContain("|| (it.changeType === 'connector_connect_request' && Boolean(it.changeData?.requestId || (it.changeData?.userId && it.changeData?.provider)));");
        expect(source).toContain('<template v-else-if="isConnectRequest(it) && it.unread">');
        expect(source).toContain("@click=\"decideConnect(it, 'approve')\"");
        expect(source).toContain("@click=\"decideConnect(it, 'decline')\"");
        expect(source).toContain('else await connectorApi.decideRequest(await connectRequestId(it.changeData), decision);');
    });

    it('answers a custom app added with approval through the server approval route', () => {
        expect(source).toContain("const isCustomAppRequest = (it) => it.changeType === 'connector_custom_app_request' && Boolean(it.changeData?.serverId);");
        expect(source).toContain('if (isCustomAppRequest(it)) await connectorApi.decideServer(String(it.changeData.serverId), decision);');
    });

    it('finds the request by member and app for a notice sent before it carried the request id', () => {
        expect(source).toContain('const { requests = [] } = (await connectorApi.connectRequests()) || {};');
        expect(source).toContain('const found = requests.find((r) => r.userId === String(data.userId) && r.provider === String(data.provider));');
    });

    it('marks the notice done once answered, or once another admin answered it first', () => {
        expect(source).toContain("if (e?.code !== 'request_decided') {");
        expect(source).toContain("$toast.info(t('Inbox.connect_request_already')");
        expect(source).toContain('    await markDone(it);\n    loadCounts();');
    });
});

describe('a custom app request', () => {
    it('shows the server address whole and as text', () => {
        const html = renderNotice({ changeType: 'connector_custom_app_request', changeData: { name: 'Notion', url: 'https://mcp.notion.com/mcp?a=<b>' } }, { t: (key) => key, changeText: (v) => v });
        expect(html).toContain('https://mcp.notion.com/mcp?a=&lt;b&gt;');
    });
});
