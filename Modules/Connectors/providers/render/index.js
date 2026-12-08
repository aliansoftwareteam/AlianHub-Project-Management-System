/* Render's own MCP server (task 123). Its OAuth admits only Render's own plugins and registers no other client, so a
 * member pastes a Render API key, which the server takes as a Bearer token. */
module.exports = {
    id: 'render',
    name: 'Render',
    transport: 'mcp',
    mcp: { url: 'https://mcp.render.com/mcp' },
    auth: { personalToken: true },
    products: { services: [] },
    egressHosts: ['mcp.render.com'],
    rateLimit: { statuses: [429] },
};
