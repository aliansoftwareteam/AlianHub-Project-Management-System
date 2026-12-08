const { accountFromToken } = require('../../tokenAccount');

/* Attio's own MCP server (task 123): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'attio',
    name: 'Attio',
    transport: 'mcp',
    mcp: { url: 'https://mcp.attio.com/mcp' },
    auth: {
        authorizeUrl: 'https://app.attio.com/oidc/authorize',
        tokenUrl: 'https://app.attio.com/oidc/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://app.attio.com/oauth/register',
        baseScopes: ['openid', 'email', 'offline_access'],
    },
    products: { crm: ['mcp'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.attio.com', 'app.attio.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
