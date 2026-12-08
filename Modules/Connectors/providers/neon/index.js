const { accountFromToken } = require('../../tokenAccount');

/* Neon's own MCP server (task 124): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. Read access only, as for Supabase. */
module.exports = {
    id: 'neon',
    name: 'Neon',
    transport: 'mcp',
    mcp: { url: 'https://mcp.neon.tech/mcp' },
    auth: {
        authorizeUrl: 'https://mcp.neon.tech/api/authorize',
        tokenUrl: 'https://mcp.neon.tech/api/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.neon.tech/api/register',
    },
    products: { databases: ['read'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.neon.tech'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
