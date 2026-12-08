const { accountFromToken } = require('../../tokenAccount');

/* Vercel's own MCP server (task 123). It registers a public client for itself (seen live 2026-12-07 with a localhost
 * redirect address), so nothing need be set; an instance or company app set as CONNECTOR_VERCEL_CLIENT_* still wins,
 * for an install whose redirect address Vercel will not register. `offline_access` is what makes Vercel send a
 * refresh token. No revokeUrl: revoking a confidential client's token needs its secret, which a revoke call does not
 * send. Endpoints from its published metadata, read 2026-12-07. */
module.exports = {
    id: 'vercel',
    name: 'Vercel',
    transport: 'mcp',
    mcp: { url: 'https://mcp.vercel.com/' },
    auth: {
        authorizeUrl: 'https://vercel.com/oauth/authorize',
        tokenUrl: 'https://api.vercel.com/login/oauth/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://api.vercel.com/login/oauth/register',
        baseScopes: ['openid', 'email', 'offline_access'],
    },
    products: { projects: [] },
    readAccount: accountFromToken(),
    egressHosts: ['mcp.vercel.com', 'vercel.com', 'api.vercel.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
