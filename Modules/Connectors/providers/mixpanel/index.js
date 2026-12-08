const { accountFromToken } = require('../../tokenAccount');

/* Mixpanel's own MCP server (task 122): it signs clients up itself. Endpoints from its published metadata, read 2026-12-05. Its server asks for every scope it lists. */
module.exports = {
    id: 'mixpanel',
    name: 'Mixpanel',
    transport: 'mcp',
    mcp: { url: 'https://mcp.mixpanel.com/mcp' },
    auth: {
        authorizeUrl: 'https://mixpanel.com/oauth/authorize',
        tokenUrl: 'https://mixpanel.com/oauth/token/',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://mixpanel.com/oauth/mcp/register/',
    },
    products: { analytics: ['projects', 'analysis', 'events', 'insights', 'segmentation', 'retention', 'data:read', 'funnels', 'flows', 'data_definitions', 'dashboard_reports', 'experiments', 'feature_flags', 'metrics', 'bookmarks', 'cohorts', 'annotations', 'alerts', 'business_context', 'context', 'custom_events', 'custom_properties', 'custom_alerts', 'agent_flows', 'user_details'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['mcp.mixpanel.com', 'mixpanel.com'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
