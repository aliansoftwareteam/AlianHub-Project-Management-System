const { accountFromToken } = require('../../tokenAccount');

/* Firecrawl's OAuth MCP endpoint signs clients up itself; its API keys go in a header of their own, which connectors
 * do not send. Endpoints from its published metadata, read 2026-12-05 (task 124). */
module.exports = {
    id: 'firecrawl',
    name: 'Firecrawl',
    transport: 'mcp',
    mcp: { url: 'https://mcp.firecrawl.dev/v2/mcp-oauth' },
    auth: {
        authorizeUrl: 'https://www.firecrawl.dev/api/oauth/authorize',
        tokenUrl: 'https://www.firecrawl.dev/api/oauth/token',
        revokeUrl: 'https://www.firecrawl.dev/api/oauth/revoke',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://www.firecrawl.dev/api/oauth/register',
        baseScopes: ['offline_access'],
    },
    products: { web: ['firecrawl:global'] },
    readAccount: accountFromToken([], []),
    egressHosts: ['mcp.firecrawl.dev', 'www.firecrawl.dev'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
