module.exports = {
    id: 'regional',
    name: 'Regional',
    transport: 'mcp',
    mcp: { url: 'https://mcp.{site}/mcp', vars: { site: { choices: ['one.test', 'two.test'] } } },
    auth: { personalToken: true },
    products: { data: [] },
    egressHosts: ['mcp.one.test', 'mcp.two.test'],
};
