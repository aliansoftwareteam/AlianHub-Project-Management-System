const { accountFromToken } = require('../../tokenAccount');

/* Ahrefs's own MCP server (task 123): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05.
 * Its grant types are only authorization_code and implicit, so it issues no refresh token (checked 2026-12-07): the
 * access token is kept alone and the person reconnects when it expires. */
module.exports = {
    id: 'ahrefs',
    name: 'Ahrefs',
    transport: 'mcp',
    mcp: { url: 'https://api.ahrefs.com/mcp/mcp' },
    auth: {
        authorizeUrl: 'https://app.ahrefs.com/web/oauth/authorize',
        tokenUrl: 'https://ahrefs.com/oauth/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://api.ahrefs.com/mcp/register',
        noRefresh: true,
    },
    products: { seo: ['apiv3-mcp'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['api.ahrefs.com', 'app.ahrefs.com', 'ahrefs.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
