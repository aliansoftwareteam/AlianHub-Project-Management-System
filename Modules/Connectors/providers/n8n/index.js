/* n8n Cloud's instance-level MCP server, one per instance (task 124). Only *.app.n8n.cloud is reached: a self-hosted
 * n8n is added as a custom app instead, so this connector never goes to a host of a member's choosing. A member
 * pastes the MCP access token from Settings › Instance-level MCP. */
module.exports = {
    id: 'n8n',
    name: 'n8n',
    transport: 'mcp',
    mcp: { url: 'https://{instance}.app.n8n.cloud/mcp-server/http', vars: { instance: { pattern: '^[a-z0-9][a-z0-9-]{0,62}$' } } },
    auth: { personalToken: true },
    products: { workflows: [] },
    egressHosts: ['*.app.n8n.cloud'],
    rateLimit: { statuses: [429] },
};
