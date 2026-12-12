module.exports = {
    id: 'orgsso',
    name: 'Org SSO',
    transport: 'mcp',
    mcp: { url: 'https://mcp.org.test/{org}', vars: { org: { pattern: '^[a-z0-9-]{1,30}$' } } },
    auth: {
        authorizeUrl: 'https://auth.org.test/authorize',
        tokenUrl: 'https://auth.org.test/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://auth.org.test/register',
    },
    products: { work: [] },
    readAccount: () => ({ id: 'acct-1', label: '' }),
    egressHosts: ['mcp.org.test', 'auth.org.test'],
};
