const { accountFromToken } = require('../../tokenAccount');

/* GitLab's own MCP server (task 124): its token endpoint takes only confidential clients, so the sign-up asks for a secret. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'gitlab',
    name: 'GitLab',
    transport: 'mcp',
    mcp: { url: 'https://gitlab.com/api/v4/mcp' },
    auth: {
        authorizeUrl: 'https://gitlab.com/oauth/authorize',
        tokenUrl: 'https://gitlab.com/oauth/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://gitlab.com/oauth/register',
        registrationAuth: 'client_secret_post',
    },
    products: { repos: ['mcp'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['gitlab.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
