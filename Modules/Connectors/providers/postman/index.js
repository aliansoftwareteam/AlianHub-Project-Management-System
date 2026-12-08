const { accountFromToken } = require('../../tokenAccount');

/* Postman's own MCP server (task 123): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'postman',
    name: 'Postman',
    transport: 'mcp',
    mcp: { url: 'https://mcp.postman.com/mcp' },
    auth: {
        authorizeUrl: 'https://mcp.postman.com/authorize',
        tokenUrl: 'https://mcp.postman.com/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.postman.com/register',
    },
    products: { apis: [] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.postman.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
