const { accountFromToken } = require('../../tokenAccount');

/* Exa's MCP server signs clients up itself; a pasted Exa key would go in its own header, which connectors do not send.
 * Endpoints from its published metadata, read 2026-12-05 (task 126). */
module.exports = {
    id: 'exa',
    name: 'Exa',
    transport: 'mcp',
    mcp: { url: 'https://mcp.exa.ai/mcp' },
    auth: {
        authorizeUrl: 'https://auth.exa.ai/oauth/authorize',
        tokenUrl: 'https://auth.exa.ai/api/oauth/token',
        revokeUrl: 'https://auth.exa.ai/api/oauth/revoke',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://auth.exa.ai/api/oauth/register',
    },
    products: { search: ['mcp:tools'] },
    readAccount: accountFromToken([], []),
    egressHosts: ['mcp.exa.ai', 'auth.exa.ai'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
