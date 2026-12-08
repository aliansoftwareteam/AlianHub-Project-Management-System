const { accountFromToken } = require('../../tokenAccount');

/* Zoom's own MCP server (task 124). Zoom registers no clients itself, so a General app from the Zoom App Marketplace
 * is set as CONNECTOR_ZOOM_CLIENT_*. Its token endpoint takes the client only as HTTP Basic. No scope is asked for:
 * Zoom grants the scopes ticked on the app, and refuses a request naming one the app lacks. Endpoints from its
 * published metadata, read 2026-12-05. */
module.exports = {
    id: 'zoom',
    name: 'Zoom',
    transport: 'mcp',
    mcp: { url: 'https://mcp.zoom.us/mcp/zoom/streamable' },
    auth: {
        authorizeUrl: 'https://zoom.us/oauth/authorize',
        tokenUrl: 'https://zoom.us/oauth/token',
        pkce: 'S256',
        tokenAuth: 'client_secret_basic',
    },
    products: { meetings: [] },
    readAccount: accountFromToken(),
    egressHosts: ['mcp.zoom.us', 'zoom.us'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
