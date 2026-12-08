import { describe, expect, it } from 'vitest';
import { filterYours, KIND, yourItems } from '@/views/Integrations/yourConnectors';

const builtIn = (provider, status = 'connected') => ({ provider, connection: { connectionId: `conn-${provider}`, status, account: { label: `maya@${provider}.test` } } });
const server = (provider, over = {}) => ({
    serverId: `s-${provider}`, provider, name: provider.toUpperCase(), url: `https://${provider}.example.com/mcp`, addedByMe: false, mayManage: false, mayDecide: false,
    connection: { connected: true, connectionId: `conn-${provider}`, status: 'connected' }, ...over,
});

describe('your connectors list', () => {
    const items = yourItems({
        mine: [builtIn('slack'), builtIn('google', 'broken')],
        servers: [server('custom_a', { addedByMe: true, mayManage: true }), server('custom_b', { connection: { connected: false } })],
        nameOf: (provider) => provider[0].toUpperCase() + provider.slice(1),
    });

    it('joins built-in connections and connected custom apps, the one needing attention first', () => {
        expect(items.map((item) => item.key)).toEqual(['google', 'custom_a', 'slack']);
        expect(items.find((item) => item.key === 'custom_a')).toMatchObject({ custom: true, detail: 'custom_a.example.com', mayRemove: true, addedByMe: true });
        expect(items.find((item) => item.key === 'slack')).toMatchObject({ custom: false, detail: 'maya@slack.test', connectionId: 'conn-slack' });
    });

    it('narrows by words, by kind and to the apps the person added', () => {
        expect(filterYours(items, { query: 'slack.test' }).map((item) => item.key)).toEqual(['slack']);
        expect(filterYours(items, { kind: KIND.CUSTOM }).map((item) => item.key)).toEqual(['custom_a']);
        expect(filterYours(items, { kind: KIND.BUILTIN }).map((item) => item.key)).toEqual(['google', 'slack']);
        expect(filterYours(items, { addedByMe: true }).map((item) => item.key)).toEqual(['custom_a']);
    });
});
