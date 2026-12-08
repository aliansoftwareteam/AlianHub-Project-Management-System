const { accountFromToken } = require('../../tokenAccount');

/* Fireflies.ai's own MCP server (task 122): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'fireflies',
    name: 'Fireflies.ai',
    transport: 'mcp',
    mcp: { url: 'https://api.fireflies.ai/mcp' },
    auth: {
        authorizeUrl: 'https://api.fireflies.ai/authorize',
        tokenUrl: 'https://api.fireflies.ai/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://api.fireflies.ai/register',
    },
    products: { meetings: ['profile', 'email', 'askfred.read'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['api.fireflies.ai'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
