module.exports = {
    id: 'openplain',
    name: 'Open Plain',
    transport: 'mcp',
    mcp: { url: 'https://mcp.open.test/mcp' },
    auth: { none: true },
    products: { docs: [] },
    egressHosts: ['mcp.open.test'],
};
