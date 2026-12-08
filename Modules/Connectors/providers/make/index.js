const { accountFromToken } = require('../../tokenAccount');

/* Make's MCP server signs clients up itself and no longer takes API keys; one sign-in serves every zone. Its token
 * endpoint takes only confidential clients. Endpoints from its published metadata, read 2026-12-05 (task 125). */
module.exports = {
    id: 'make',
    name: 'Make',
    transport: 'mcp',
    mcp: { url: 'https://mcp.make.com/v2' },
    auth: {
        authorizeUrl: 'https://www.make.com/oauth/v2/authorize',
        tokenUrl: 'https://www.make.com/oauth/v2/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://www.make.com/oauth/v2/register/mcp',
        registrationAuth: 'client_secret_post',
    },
    products: { scenarios: [] },
    readAccount: accountFromToken([], []),
    egressHosts: ['mcp.make.com', 'www.make.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
