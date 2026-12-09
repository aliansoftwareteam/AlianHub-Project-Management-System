module.exports = {
    id: 'zonekey',
    name: 'Zone Key',
    transport: 'mcp',
    mcp: { url: '{address}', vars: { address: { url: true, secret: true } } },
    auth: { none: true },
    products: { mail: [] },
    egressHosts: ['*.keyed.test'],
};
