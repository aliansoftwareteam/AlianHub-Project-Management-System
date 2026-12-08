const { accountFromToken } = require('../../tokenAccount');

/* Jotform's own MCP server (task 122): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. Read access only. */
module.exports = {
    id: 'jotform',
    name: 'Jotform',
    transport: 'mcp',
    mcp: { url: 'https://mcp.jotform.com/' },
    auth: {
        authorizeUrl: 'https://oauth2.jotform.com/authorize',
        tokenUrl: 'https://oauth2.jotform.com/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://oauth2.jotform.com/register-public-client',
    },
    products: { forms: ['readOnly'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.jotform.com', 'oauth2.jotform.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
