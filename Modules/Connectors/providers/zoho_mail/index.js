const { accountFromToken } = require('../../tokenAccount');

/* Zoho's MCP servers are built per organisation in the Zoho MCP console, which hands out an address with its key in
 * it (task 126). A server may also ask for Zoho sign-in: its own metadata names the sign-in endpoints on mcp.zoho.*,
 * read at the pasted address (auth.discover), and each server keeps its own clients. The address stays in the
 * secrets store, and one connection's address is offered to the other Zoho app (mcp.sharedAddress). The .com, .in and .eu hosts are confirmed (2026-12-07); others are added once seen. */
module.exports = {
    id: 'zoho_mail',
    name: 'Zoho Mail',
    transport: 'mcp',
    mcp: { url: '{address}', vars: { address: { url: true, secret: true } }, sharedAddress: 'zoho' },
    auth: { discover: true, pkce: 'S256' },
    products: { mail: [] },
    readAccount: accountFromToken(['user_id', 'zuid', 'account_id']),
    egressHosts: ['*.zohomcp.com', '*.zohomcp.in', '*.zohomcp.eu', 'mcp.zoho.com', 'mcp.zoho.in', 'mcp.zoho.eu'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant', 'invalid_code'],
};
