const apiBase = () => String(process.env.APIURL || '').replace(/\/+$/, '');
const callbackPath = (provider) => `/api/v1/connector-oauth/${provider}/callback`;
/* A hosted instance's app returns to the shared sign-in service, which forwards to this instance's own callback. */
const redirectUri = (provider, app) => (app && app.redirectUri ? app.redirectUri : `${apiBase()}${callbackPath(provider)}`);

/* A server that takes a Client ID Metadata Document fetches this address itself, so it is usable only over https. */
const CLIENT_METADATA_PATH = '/api/v1/connector-oauth/client-metadata.json';
const clientMetadataUrl = () => `${apiBase()}${CLIENT_METADATA_PATH}`;
const clientMetadataUsable = () => /^https:\/\/[^/]+/.test(apiBase());

module.exports = { apiBase, callbackPath, redirectUri, CLIENT_METADATA_PATH, clientMetadataUrl, clientMetadataUsable };
