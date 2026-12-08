const { accountFromToken } = require('../../tokenAccount');

/* Klaviyo's own MCP server (task 124): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'klaviyo',
    name: 'Klaviyo',
    transport: 'mcp',
    mcp: { url: 'https://mcp.klaviyo.com/mcp' },
    auth: {
        authorizeUrl: 'https://mcp.klaviyo.com/authorize',
        tokenUrl: 'https://mcp.klaviyo.com/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.klaviyo.com/register',
    },
    products: { marketing: [] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.klaviyo.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
