const { accountFromToken } = require('../../tokenAccount');

/* PostHog's own MCP server (task 124): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. Read scopes only. */
module.exports = {
    id: 'posthog',
    name: 'PostHog',
    transport: 'mcp',
    mcp: { url: 'https://mcp.posthog.com/mcp' },
    auth: {
        authorizeUrl: 'https://oauth.posthog.com/oauth/authorize/',
        tokenUrl: 'https://oauth.posthog.com/oauth/token/',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://oauth.posthog.com/oauth/register/',
        baseScopes: ['openid', 'email'],
    },
    products: { analytics: ['user:read', 'organization:read', 'project:read', 'query:read', 'insight:read', 'dashboard:read', 'feature_flag:read', 'experiment:read', 'event_definition:read', 'error_tracking:read'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.posthog.com', 'oauth.posthog.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
