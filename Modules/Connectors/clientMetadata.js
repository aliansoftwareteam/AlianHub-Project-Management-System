const registry = require('./registry');
const callbacks = require('./callbacks');

/* AlianHub's Client ID Metadata Document (draft-ietf-oauth-client-id-metadata-document, MCP 2025-11-25): a provider
 * that takes one fetches this address, which is also the client id, instead of having AlianHub register. It names
 * every callback a provider signing in this way may send a person back to. A public client, bound by PKCE. */
const documentFor = () => ({
    client_id: callbacks.clientMetadataUrl(),
    client_name: 'AlianHub',
    client_uri: callbacks.apiBase(),
    redirect_uris: registry.list()
        .filter((definition) => definition.auth.registration === 'metadata_document')
        .map((definition) => callbacks.redirectUri(definition.id)),
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
});

const serve = (req, res) => {
    if (!callbacks.clientMetadataUsable()) return res.status(404).send({ status: false, statusText: 'Not found.' });
    res.set('Cache-Control', 'public, max-age=3600');
    return res.type('application/json').send(JSON.stringify(documentFor()));
};

module.exports = { documentFor, serve };
