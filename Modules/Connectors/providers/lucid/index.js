const { accountFromToken } = require('../../tokenAccount');

/* Lucid's own MCP server (task 123): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'lucid',
    name: 'Lucid',
    transport: 'mcp',
    mcp: { url: 'https://mcp.lucid.app/mcp' },
    auth: {
        authorizeUrl: 'https://mcp.lucid.app/oauth/authorize',
        tokenUrl: 'https://mcp.lucid.app/oauth/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.lucid.app/oauth/register',
        baseScopes: ['offline_access'],
    },
    products: { diagrams: [] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.lucid.app'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
