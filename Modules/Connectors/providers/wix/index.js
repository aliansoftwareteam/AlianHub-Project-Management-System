const { accountFromToken } = require('../../tokenAccount');

/* Wix's own MCP server (task 124): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'wix',
    name: 'Wix',
    transport: 'mcp',
    mcp: { url: 'https://mcp.wix.com/mcp' },
    auth: {
        authorizeUrl: 'https://mcp.wix.com/authorize',
        tokenUrl: 'https://mcp.wix.com/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.wix.com/register',
        baseScopes: ['offline_access'],
    },
    products: { sites: [] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.wix.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
