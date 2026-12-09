jest.mock('../Modules/Agents/engine/agentFetch', () => ({ callApi: jest.fn() }));
jest.mock('../Modules/Agents/engine/egressContext', () => ({ run: (_ctx, fn) => fn() }));

const agentFetch = require('../Modules/Agents/engine/agentFetch');
const discovery = require('../Modules/Connectors/discovery');

const DEFINITION = { id: 'zoho_mail', name: 'Zoho Mail', auth: { discover: true }, egressHosts: ['*.zohomcp.com', 'mcp.zoho.com'] };
const ADDRESS = 'https://acme.zohomcp.com/mcp/message';
const SERVER_META = {
    authorization_endpoint: 'https://mcp.zoho.com/oauth/authorize',
    token_endpoint: 'https://mcp.zoho.com/oauth/token',
    registration_endpoint: 'https://mcp.zoho.com/oauth/register',
    code_challenge_methods_supported: ['S256'],
};

const answer = (issuer) => agentFetch.callApi.mockImplementation(async (url) => {
    const { hostname, pathname } = new URL(url);
    if (pathname.startsWith('/.well-known/oauth-protected-resource')) return { status: 200, body: JSON.stringify({ authorization_servers: [issuer] }) };
    if (hostname === new URL(issuer).hostname && pathname.startsWith('/.well-known/oauth-authorization-server')) return { status: 200, body: JSON.stringify(SERVER_META) };
    return { status: 404, body: '' };
});
const hostsAsked = () => agentFetch.callApi.mock.calls.map(([url]) => new URL(url).hostname);

beforeEach(() => {
    jest.clearAllMocks();
    discovery.cache.clear();
});

describe('signing in at a pasted address', () => {
    it('reads the sign-in endpoints from an authorization server on a host the definition names', async () => {
        answer('https://mcp.zoho.com');
        const found = await discovery.definitionAt({ companyId: 'c1', actor: 'u1', definition: DEFINITION, address: ADDRESS });
        expect(found.auth).toMatchObject({ discovered: true, tokenUrl: SERVER_META.token_endpoint, registration: 'dynamic' });
    });

    it('never asks an authorization server on another host for its metadata', async () => {
        answer('https://evil.example.com');
        await expect(discovery.definitionAt({ companyId: 'c1', actor: 'u1', definition: DEFINITION, address: ADDRESS })).rejects.toMatchObject({ code: 'sign_in_unknown' });
        expect(hostsAsked()).not.toContain('evil.example.com');
    });

    it('drops expired entries when it keeps a new one', async () => {
        answer('https://mcp.zoho.com');
        discovery.cache.set('stale', { definition: {}, until: Date.now() - 1 });
        await discovery.definitionAt({ companyId: 'c1', actor: 'u1', definition: DEFINITION, address: ADDRESS });
        expect(discovery.cache.has('stale')).toBe(false);
        expect(discovery.cache.size).toBe(1);
    });
});
