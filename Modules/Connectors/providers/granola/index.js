const { accountFromToken } = require('../../tokenAccount');

/* Granola's own MCP server (task 122): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'granola',
    name: 'Granola',
    transport: 'mcp',
    mcp: { url: 'https://mcp.granola.ai/mcp' },
    auth: {
        authorizeUrl: 'https://mcp-auth.granola.ai/oauth2/authorize',
        tokenUrl: 'https://mcp-auth.granola.ai/oauth2/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp-auth.granola.ai/oauth2/register',
        baseScopes: ['openid', 'email', 'offline_access'],
    },
    products: { meetings: [] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.granola.ai', 'mcp-auth.granola.ai'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
