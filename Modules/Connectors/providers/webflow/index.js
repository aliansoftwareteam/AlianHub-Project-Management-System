const { accountFromToken } = require('../../tokenAccount');

/* Webflow's own MCP server (task 124): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'webflow',
    name: 'Webflow',
    transport: 'mcp',
    mcp: { url: 'https://mcp.webflow.com/mcp' },
    auth: {
        authorizeUrl: 'https://mcp.webflow.com/oauth/authorize',
        tokenUrl: 'https://mcp.webflow.com/oauth/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mcp.webflow.com/oauth/register',
    },
    products: { sites: [] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.webflow.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
