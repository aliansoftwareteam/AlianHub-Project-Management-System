/* Microsoft Learn's MCP server answers anyone, so a connection holds no token (task 126). Checked 2026-12-05. */
module.exports = {
    id: 'microsoft_learn',
    name: 'Microsoft Learn',
    transport: 'mcp',
    mcp: { url: 'https://learn.microsoft.com/api/mcp' },
    auth: { none: true },
    products: { docs: [] },
    egressHosts: ['learn.microsoft.com'],
    rateLimit: { statuses: [429] },
};
