/* Context7 serves library docs without a key, at a lower rate limit (task 125). Checked 2026-12-05. */
module.exports = {
    id: 'context7',
    name: 'Context7',
    transport: 'mcp',
    mcp: { url: 'https://mcp.context7.com/mcp' },
    auth: { none: true },
    products: { docs: [] },
    egressHosts: ['mcp.context7.com'],
    rateLimit: { statuses: [429] },
};
