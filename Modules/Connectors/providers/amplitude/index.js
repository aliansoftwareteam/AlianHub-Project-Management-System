const { accountFromToken } = require('../../tokenAccount');

/* Amplitude's own MCP server (task 124): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. Read access only. */
module.exports = {
    id: 'amplitude',
    name: 'Amplitude',
    transport: 'mcp',
    mcp: { url: 'https://mcp.amplitude.com/mcp' },
    auth: {
        authorizeUrl: 'https://mcp.amplitude.com/authorize',
        tokenUrl: 'https://mcp.amplitude.com/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.amplitude.com/register',
        baseScopes: ['offline_access'],
    },
    products: { analytics: ['all:read'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.amplitude.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
