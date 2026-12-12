const { accountFromToken } = require('../../tokenAccount');

/* Zapier's MCP server signs clients up itself. Endpoints from its published metadata, read 2026-12-05 (task 126). */
module.exports = {
    id: 'zapier',
    name: 'Zapier',
    transport: 'mcp',
    mcp: { url: 'https://mcp.zapier.com/api/v1/connect' },
    auth: {
        authorizeUrl: 'https://mcp.zapier.com/oauth/authorize',
        tokenUrl: 'https://mcp.zapier.com/api/v1/oauth/token',
        revokeUrl: 'https://mcp.zapier.com/api/v1/oauth/revoke',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.zapier.com/api/v1/oauth/register',
    },
    products: { actions: ['openid', 'profile', 'email'] },
    readAccount: accountFromToken([], []),
    egressHosts: ['mcp.zapier.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
