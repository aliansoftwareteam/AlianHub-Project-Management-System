const { accountFromToken } = require('../tokenAccount');

const SCOPE = 'https://www.googleapis.com/auth/';

/* Google's Workspace MCP servers (task 123), one per product, all signed in through one Google Cloud OAuth client
 * ("Web application", marked for an AI-powered agent) with each product's MCP API enabled. Endpoints and scopes
 * from each server's published metadata, read 2026-12-05.
 * No revokeUrl: an install may set the same client for all five, and Google revokes a grant for the whole client,
 * so disconnecting one app would sign the member out of the others. `prompt=consent` makes Google send a refresh
 * token on every sign-in, which it otherwise sends only the first time a client is approved. */
const googleWorkspaceMcp = ({ id, name, host, products }) => ({
    id,
    name,
    transport: 'mcp',
    mcp: { url: `https://${host}/mcp/v1` },
    auth: {
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
        pkce: 'S256',
        extraParams: { access_type: 'offline', prompt: 'consent' },
        baseScopes: ['openid', 'email'],
    },
    products,
    readAccount: accountFromToken(),
    egressHosts: [host, 'accounts.google.com', 'oauth2.googleapis.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
});

module.exports = { googleWorkspaceMcp, SCOPE };
