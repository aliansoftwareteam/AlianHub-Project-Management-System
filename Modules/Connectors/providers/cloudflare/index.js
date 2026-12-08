const { accountFromToken } = require('../../tokenAccount');

/* Cloudflare's own MCP server (task 122): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'cloudflare',
    name: 'Cloudflare',
    transport: 'mcp',
    mcp: { url: 'https://mcp.cloudflare.com/mcp' },
    auth: {
        authorizeUrl: 'https://mcp.cloudflare.com/authorize',
        tokenUrl: 'https://mcp.cloudflare.com/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.cloudflare.com/register',
        baseScopes: ['offline_access'],
    },
    products: { account: ['user:read', 'account:read'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.cloudflare.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
