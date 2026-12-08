const { accountFromToken } = require('../../tokenAccount');

/* Miro's own MCP server (task 123): its token endpoint takes only confidential clients, so the sign-up asks for a secret. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'miro',
    name: 'Miro',
    transport: 'mcp',
    mcp: { url: 'https://mcp.miro.com/' },
    auth: {
        authorizeUrl: 'https://mcp.miro.com/authorize',
        tokenUrl: 'https://mcp.miro.com/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.miro.com/register',
        registrationAuth: 'client_secret_post',
        baseScopes: ['openid', 'email'],
    },
    products: { boards: ['boards:read', 'boards:write'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.miro.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
