module.exports = {
    id: 'mailish',
    name: 'mailish',
    transport: 'mcp',
    mcp: { url: '{address}', vars: { address: { url: true, secret: true } }, sharedAddress: 'zone' },
    auth: { discover: true, pkce: 'S256' },
    products: { work: [] },
    readAccount: ({ tokenResponse }) => ({ id: String(tokenResponse.user_id), label: '' }),
    egressHosts: ['*.zone.test', 'mcp.zone.test'],
};
