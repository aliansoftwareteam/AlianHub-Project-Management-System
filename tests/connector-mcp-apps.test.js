
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Modules/Agents/engine/safeFetch', () => ({
    ...jest.requireActual('../Modules/Agents/engine/safeFetch'),
    safeFetch: jest.fn(async () => ({ status: 200, headers: {}, body: '{"access_token":"at","refresh_token":"rt","expires_in":28800,"scope":""}' })),
}));

const { safeFetch } = require('../Modules/Agents/engine/safeFetch');
const { validate } = require('../Modules/Connectors/validate');
const registry = require('../Modules/Connectors/registry');
const connectorTools = require('../Modules/Connectors/tools');
const providerApi = require('../Modules/Connectors/providerApi');
const { accountFromToken } = require('../Modules/Connectors/tokenAccount');
const endpoint = require('../Modules/Connectors/endpoint');

/* The apps reached through their own MCP servers (tasks 075, 094, 095): each a folder of data that validates, whose
 * tools each connection lists from the server, and that signs in the way its server allows. */

const TASK_122_APPS = ['granola', 'fireflies', 'miro', 'lucid', 'gitlab', 'railway', 'cloudflare', 'webflow', 'neon', 'postman',
    'huggingface', 'wix', 'posthog', 'mixpanel', 'amplitude', 'attio', 'klaviyo', 'ahrefs', 'jotform'];
const TASK_123_APPS = ['gmail', 'googledocs', 'googlesheets', 'googleslides', 'googletasks', 'vercel', 'zoom'];
const TASK_123_KEY_ONLY = ['render'];
const TASK_124_SELF_REGISTERING = ['zapier', 'make', 'exa', 'firecrawl'];
const TASK_124_NO_SIGN_IN = ['microsoft_learn', 'context7'];
const TASK_124_DISCOVERED = ['zoho_mail', 'zoho_crm'];
const TASK_124_KEY_ONLY = ['n8n'];
const TASK_124_ADDRESS_PER_CONNECTION = ['n8n', 'zoho_mail', 'zoho_crm'];
const TASK_124_APPS = [...new Set([...TASK_124_SELF_REGISTERING, ...TASK_124_NO_SIGN_IN, ...TASK_124_DISCOVERED, ...TASK_124_KEY_ONLY, ...TASK_124_ADDRESS_PER_CONNECTION])];
const MCP_APPS = ['notion', 'github', 'supabase', 'upwork', 'wisprflow', 'dropbox', 'hubspot', 'canva', ...TASK_122_APPS, ...TASK_123_APPS, ...TASK_123_KEY_ONLY, ...TASK_124_APPS];
const TASK_123_SELF_REGISTERING = ['vercel'];
const SELF_REGISTERING = ['notion', 'supabase', 'upwork', 'wisprflow', 'canva', ...TASK_122_APPS, ...TASK_123_SELF_REGISTERING, ...TASK_124_SELF_REGISTERING];
const documentSignIn = () => {
    const { registrationUrl, ...auth } = registry.get('vercel').auth;
    return { ...registry.get('vercel'), auth: { ...auth, registration: 'metadata_document' } };
};
const ENV_KEYS = ['CONNECTORS', 'AGENT_TAINT_ROUTING', 'CONNECTOR_GITHUB_CLIENT_ID', 'CONNECTOR_GITHUB_CLIENT_SECRET', 'HOSTING_MODE', 'APIURL'];
const before = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

beforeEach(() => {
    process.env.CONNECTORS = MCP_APPS.join(',');
    process.env.AGENT_TAINT_ROUTING = 'on';
    delete process.env.CONNECTOR_GITHUB_CLIENT_ID;
    delete process.env.CONNECTOR_GITHUB_CLIENT_SECRET;
    delete process.env.HOSTING_MODE;
    jest.clearAllMocks();
});

afterAll(() => Object.entries(before).forEach(([k, v]) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; }));

describe('every app reached through its MCP server', () => {
    it('validates and is reached over https at a host it names', () => {
        MCP_APPS.forEach((id) => {
            const definition = registry.get(id);
            expect({ id, problems: definition ? validate(definition) : ['missing'] }).toEqual({ id, problems: [] });
            expect(definition.transport).toBe('mcp');
            if (TASK_124_ADDRESS_PER_CONNECTION.includes(id)) expect(endpoint.publicVars(definition).length).toBeGreaterThan(0);
            else expect(definition.egressHosts).toContain(new URL(definition.mcp.url).hostname);
        });
    });

    it('ships no catalog tools: each connection lists its own from the server', () => {
        expect(connectorTools.all().filter((tool) => MCP_APPS.includes(tool.provider))).toEqual([]);
    });
});

describe('how each app signs in', () => {
    it('offers the apps that register themselves with nothing set for them', () => {
        SELF_REGISTERING.forEach((id) => expect({ id, signIn: registry.signIns(id, { companyApps: [] }) }).toEqual({ id, signIn: ['oauth'] }));
    });

    it('offers Render by a pasted API key alone, since its sign-in admits only its own plugins', () => {
        TASK_123_KEY_ONLY.forEach((id) => expect({ id, signIn: registry.signIns(id, { companyApps: [] }) }).toEqual({ id, signIn: ['token'] }));
    });

    it('offers the task 124 apps with no sign-in or a pasted key alone', () => {
        TASK_124_NO_SIGN_IN.forEach((id) => expect({ id, signIn: registry.signIns(id, { companyApps: [] }) }).toEqual({ id, signIn: ['none'] }));
        TASK_124_KEY_ONLY.forEach((id) => expect({ id, signIn: registry.signIns(id, { companyApps: [id] }) }).toEqual({ id, signIn: ['token'] }));
    });

    it('signs in to Zoho at the sign-in its pasted server names, with no app to set', () => {
        TASK_124_DISCOVERED.forEach((id) => {
            expect({ id, signIn: registry.signIns(id, { companyApps: [] }) }).toEqual({ id, signIn: ['oauth'] });
            expect({ id, takesApp: registry.takesApp(id) }).toEqual({ id, takesApp: false });
        });
    });

    it('reaches each address-per-connection app only on the hosts it names', () => {
        expect(endpoint.resolve(registry.get('n8n'), { instance: 'acme' }).url).toBe('https://acme.app.n8n.cloud/mcp-server/http');
        expect(() => endpoint.resolve(registry.get('n8n'), { instance: 'acme.example' })).toThrow(endpoint.EndpointError);
        expect(() => endpoint.resolve(registry.get('zoho_crm'), { address: 'https://mcp.example.test/mcp?key=x' })).toThrow(endpoint.EndpointError);
        expect(endpoint.resolve(registry.get('zoho_mail'), { address: 'https://server-1.zohomcp.in/mcp/k/message' }).hosts).toEqual(['server-1.zohomcp.in']);
    });

    it('offers GitHub by personal token alone until a GitHub App is set, then both', () => {
        expect(registry.signIns('github', { companyApps: [] })).toEqual(['token']);
        process.env.CONNECTOR_GITHUB_CLIENT_ID = 'Iv1.test';
        process.env.CONNECTOR_GITHUB_CLIENT_SECRET = 'test-secret';
        expect(registry.signIns('github', { companyApps: [] })).toEqual(['oauth', 'token']);
    });

    it('does not offer HubSpot until an app is set for it, at the instance or the company', () => {
        expect(registry.isOffered('hubspot', { companyApps: [] })).toBe(false);
        expect(registry.isOffered('hubspot', { companyApps: ['hubspot'] })).toBe(true);
    });

    it('does not offer the task 123 apps until an app is set for each, at the instance or the company', () => {
        process.env.APIURL = 'http://localhost:4000/';
        TASK_123_APPS.filter((id) => !TASK_123_SELF_REGISTERING.includes(id)).forEach((id) => {
            const prefix = `CONNECTOR_${id.toUpperCase()}_CLIENT_`;
            expect({ id, offered: registry.isOffered(id, { companyApps: [] }) }).toEqual({ id, offered: false });
            expect({ id, offered: registry.isOffered(id, { companyApps: [id] }) }).toEqual({ id, offered: true });
            process.env[`${prefix}ID`] = 'client-id';
            process.env[`${prefix}SECRET`] = 'client-secret';
            try {
                expect({ id, offered: registry.isOffered(id, { companyApps: [] }) }).toEqual({ id, offered: true });
            } finally {
                delete process.env[`${prefix}ID`];
                delete process.env[`${prefix}SECRET`];
            }
        });
    });

    it('asks Google for a refresh token on every sign-in, since the five Workspace apps may share one client', () => {
        ['gmail', 'googledocs', 'googlesheets', 'googleslides', 'googletasks'].forEach((id) => {
            const url = new URL(providerApi.consentUrl({ definition: registry.get(id), clientId: 'c', redirectUri: 'https://hub.example.test/cb', scopes: registry.scopesFor(id, Object.keys(registry.get(id).products)), state: 's', challenge: 'x' }));
            expect({ id, offline: url.searchParams.get('access_type'), prompt: url.searchParams.get('prompt') }).toEqual({ id, offline: 'offline', prompt: 'consent' });
            expect(url.searchParams.get('scope').split(' ')).toEqual(expect.arrayContaining(['openid', 'email']));
        });
    });

    it('sends Zoom its app as HTTP Basic, and nothing of it in the form, since its token endpoint takes nothing else', async () => {
        const client = { clientId: 'zoom id', clientSecret: 'zoom:secret' };
        const basic = `Basic ${Buffer.from('zoom%20id:zoom%3Asecret').toString('base64')}`;
        await providerApi.exchange({ definition: registry.get('zoom'), companyId: '6f0000000000000000000c41', actor: 'u', client, code: 'c', verifier: 'v', redirectUri: 'https://hub.example.test/cb' });
        await providerApi.refresh({ definition: registry.get('zoom'), companyId: '6f0000000000000000000c41', actor: 'u', client, refreshToken: 'rt' });
        safeFetch.mock.calls.forEach(([url, opts]) => {
            const form = new URLSearchParams(opts.data);
            expect(url).toBe('https://zoom.us/oauth/token');
            expect(opts.headers.Authorization).toBe(basic);
            expect(form.has('client_id') || form.has('client_secret')).toBe(false);
        });
        expect(new URLSearchParams(safeFetch.mock.calls[0][1].data).get('code_verifier')).toBe('v');
    });

    it('keeps the app in the form for every other app', async () => {
        await providerApi.exchange({ definition: registry.get('gmail'), companyId: '6f0000000000000000000c41', actor: 'u', client: { clientId: 'f', clientSecret: 's' }, code: 'c', verifier: 'v', redirectUri: 'https://hub.example.test/cb' });
        const [, opts] = safeFetch.mock.calls[0];
        expect(opts.headers.Authorization).toBeUndefined();
        expect(Object.fromEntries(new URLSearchParams(opts.data))).toMatchObject({ client_id: 'f', client_secret: 's' });
    });

    it('refuses a token auth it does not know', () => {
        const definition = { ...registry.get('zoom'), auth: { ...registry.get('zoom').auth, tokenAuth: 'private_key_jwt' } };
        expect(validate(definition)).toEqual(['auth.tokenAuth must be client_secret_post or client_secret_basic']);
    });

    it('signs AlianHub up with Vercel as a public client bound by PKCE, so nothing need be set', async () => {
        await providerApi.register({ definition: registry.get('vercel'), companyId: '6f0000000000000000000c41', actor: 'u', redirectUri: 'https://hub.example.test/api/v1/connector-oauth/vercel/callback' });
        const [url, opts] = safeFetch.mock.calls[0];
        expect(url).toBe('https://api.vercel.com/login/oauth/register');
        expect(JSON.parse(opts.data)).toMatchObject({ token_endpoint_auth_method: 'none', redirect_uris: ['https://hub.example.test/api/v1/connector-oauth/vercel/callback'] });
    });

    it('publishes a client document whose address is its client id, naming no callback while no provider signs in by it', () => {
        process.env.APIURL = 'https://pm.example.test/';
        const document = require('../Modules/Connectors/clientMetadata').documentFor();
        expect(document).toMatchObject({
            client_id: 'https://pm.example.test/api/v1/connector-oauth/client-metadata.json',
            token_endpoint_auth_method: 'none',
            grant_types: ['authorization_code', 'refresh_token'],
        });
        expect(document.redirect_uris).toEqual([]);
    });

    it('serves the client document only over https', () => {
        const { serve } = require('../Modules/Connectors/clientMetadata');
        const res = () => { const r = { headers: {}, statusCode: 200 }; r.status = (c) => { r.statusCode = c; return r; }; r.set = (k, v) => { r.headers[k] = v; return r; }; r.type = (t) => { r.headers['Content-Type'] = t; return r; }; r.send = (b) => { r.body = b; return r; }; return r; };
        process.env.APIURL = 'http://localhost:4000/';
        expect(serve({}, res()).statusCode).toBe(404);
        process.env.APIURL = 'https://pm.example.test/';
        const ok = serve({}, res());
        expect(ok.statusCode).toBe(200);
        expect(ok.headers['Content-Type']).toBe('application/json');
        expect(JSON.parse(ok.body).client_id).toBe('https://pm.example.test/api/v1/connector-oauth/client-metadata.json');
    });

    it('sends a client named by its document as a public client: its address as client_id, no secret, PKCE', async () => {
        const client = { clientId: 'https://pm.example.test/api/v1/connector-oauth/client-metadata.json', clientSecret: '' };
        await providerApi.exchange({ definition: documentSignIn(), companyId: '6f0000000000000000000c41', actor: 'u', client, code: 'c', verifier: 'v', redirectUri: 'https://pm.example.test/api/v1/connector-oauth/vercel/callback' });
        const [url, opts] = safeFetch.mock.calls[0];
        const form = Object.fromEntries(new URLSearchParams(opts.data));
        expect(url).toBe('https://api.vercel.com/login/oauth/token');
        expect(form).toMatchObject({ client_id: client.clientId, code_verifier: 'v' });
        expect(form.client_secret).toBeUndefined();
        expect(opts.headers.Authorization).toBeUndefined();
    });

    it('refuses a document sign-in that also names a registration address', () => {
        const auth = { ...documentSignIn().auth, registrationUrl: 'https://api.vercel.com/login/oauth/register' };
        expect(validate({ ...documentSignIn(), auth })).toEqual(['auth.registration metadata_document takes no registrationUrl']);
    });

    it('asks Supabase for a confidential client, since its token endpoint takes no public one', async () => {
        await providerApi.register({ definition: registry.get('supabase'), companyId: '6f0000000000000000000c41', actor: 'u', redirectUri: 'https://hub.example.test/api/v1/connector-oauth/supabase/callback' });
        const [url, opts] = safeFetch.mock.calls[0];
        expect(url).toBe('https://api.supabase.com/platform/oauth/apps/register');
        expect(JSON.parse(opts.data)).toMatchObject({ token_endpoint_auth_method: 'client_secret_post', redirect_uris: ['https://hub.example.test/api/v1/connector-oauth/supabase/callback'] });
    });

    it('asks a token endpoint for JSON, which GitHub answers only when asked', async () => {
        await providerApi.exchange({ definition: registry.get('github'), companyId: '6f0000000000000000000c41', actor: 'u', client: { clientId: 'Iv1.test', clientSecret: 's' }, code: 'c', verifier: 'v', redirectUri: 'https://hub.example.test/cb' });
        const [url, opts] = safeFetch.mock.calls[0];
        expect(url).toBe('https://github.com/login/oauth/access_token');
        expect(opts.headers.Accept).toBe('application/json');
    });

    it('asks for no scope at all when an app grants access without scopes', () => {
        const url = new URL(providerApi.consentUrl({ definition: registry.get('notion'), clientId: 'c', redirectUri: 'https://hub.example.test/cb', scopes: [], state: 's', challenge: 'x' }));
        expect(url.searchParams.has('scope')).toBe(false);
        const wispr = new URL(providerApi.consentUrl({ definition: registry.get('wisprflow'), clientId: 'c', redirectUri: 'https://hub.example.test/cb', scopes: registry.scopesFor('wisprflow', ['meetings']), state: 's', challenge: 'x' }));
        expect(wispr.searchParams.get('scope')).toBe('openid email offline_access');
    });
});

describe('the account a token belongs to', () => {
    const idToken = (claims) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;

    it('comes from the fields an app sends, then an id token, then one stable id per person', () => {
        const read = accountFromToken(['workspace_id'], ['workspace_name']);
        expect(read({ tokenResponse: { workspace_id: 'w1', workspace_name: 'Acme' } })).toEqual({ id: 'w1', label: 'Acme' });
        expect(read({ tokenResponse: { id_token: idToken({ sub: 'u-9', email: 'p@example.test' }) } })).toEqual({ id: 'u-9', label: 'p@example.test' });
        expect(read({ tokenResponse: { access_token: 'at' } })).toEqual({ id: 'member', label: '' });
        expect(read({ tokenResponse: { id_token: 'not-a-token' } })).toEqual({ id: 'member', label: '' });
    });
});
