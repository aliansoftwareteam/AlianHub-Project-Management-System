const { accountFromToken } = require('../../tokenAccount');

/* Hugging Face's own MCP server (task 124): its token endpoint takes only confidential clients, so the sign-up asks for a secret. Endpoints from its published metadata, read 2026-12-05. */
module.exports = {
    id: 'huggingface',
    name: 'Hugging Face',
    transport: 'mcp',
    mcp: { url: 'https://huggingface.co/mcp' },
    auth: {
        authorizeUrl: 'https://huggingface.co/oauth/authorize',
        tokenUrl: 'https://huggingface.co/oauth/token',
        pkce: 'S256',
        registration: 'dynamic',
        registrationUrl: 'https://huggingface.co/oauth/register',
        registrationAuth: 'client_secret_post',
        baseScopes: ['openid', 'profile'],
    },
    products: { models: ['read-mcp'] },
    readAccount: accountFromToken(['user_id', 'account_id']),
    egressHosts: ['huggingface.co'],
    rateLimit: { statuses: [429] },
    deadGrantErrors: ['invalid_grant'],
};
