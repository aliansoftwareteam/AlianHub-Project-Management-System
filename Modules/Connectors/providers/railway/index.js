const { accountFromToken } = require('../../tokenAccount');

/* Railway's own MCP server (task 122): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'railway',
    name: 'Railway',
    transport: 'mcp',
    mcp: { url: 'https://mcp.railway.com' },
    auth: {
        authorizeUrl: 'https://backboard.railway.com/oauth/auth',
        tokenUrl: 'https://backboard.railway.com/oauth/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://backboard.railway.com/oauth/register',
        baseScopes: ['openid', 'email', 'offline_access'],
    },
    products: { projects: ['workspace:member'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.railway.com', 'backboard.railway.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
