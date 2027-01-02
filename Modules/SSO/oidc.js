const { SCHEMA_TYPE } = require("../../Config/schemaType");
const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries");
const cache = require("../../Config/cache");
const logger = require("../../Config/loggerConfig");
const { extractIdentity } = require("./helpers/ssoRules");
const { ssoSignInUser, SSO_NOT_ALLOWED } = require("./provisioning");
const { finalizeSsoSession, ssoFailed } = require("./ssoSession");
const { isKnownCompany } = require("../../Config/knownCompany");
const { sameOriginPath } = require("../Auth/helpers/sameOriginPath");

// `openid-client` is lazy-required so app load never breaks before `npm install`.
const apiBase = () => String(process.env.APIURL || '').replace(/\/$/, '');
const REDIRECT_URI = () => `${apiBase()}/api/v2/sso/oidc/callback`;
const signIns = cache.durable('auth');
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}$/;

const loadConfig = async (companyId) => ((await isKnownCompany(companyId)) ? MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.SSO_CONFIGS, data: [{ deletedStatusKey: 0, isEnabled: true }],
}, 'findOne') : null);

const buildClient = async (cfg) => {
    const { Issuer } = require('openid-client');
    const o = cfg.oidc || {};
    const issuer = o.discoveryUrl
        ? await Issuer.discover(o.discoveryUrl)
        : new Issuer({
            issuer: o.issuer,
            authorization_endpoint: o.authorizationEndpoint,
            token_endpoint: o.tokenEndpoint,
            jwks_uri: o.jwksUri,
            userinfo_endpoint: o.userinfoEndpoint,
        });
    return new issuer.Client({
        client_id: o.clientId,
        client_secret: o.clientSecret,
        redirect_uris: [REDIRECT_URI()],
        response_types: ['code'],
    });
};

/* GET /api/v2/sso/oidc/initiate?companyId= — redirect the user to the IdP. */
exports.oidcInitiate = async (req, res) => {
    try {
        const companyId = req.query.companyId || req.headers['companyid']; // tenant-scoping: sign-in starts before any session; the company only picks the IdP, and the one-time state binds the callback to it
        if (!companyId) return ssoFailed(res, 'config');
        const cfg = await loadConfig(companyId);
        if (!cfg || cfg.provider !== 'oidc') return ssoFailed(res, 'config');
        const { generators } = require('openid-client');
        const client = await buildClient(cfg);
        const state = generators.state();
        const nonce = generators.nonce();
        const codeVerifier = generators.codeVerifier();
        const codeChallenge = generators.codeChallenge(codeVerifier);
        // CSRF (state) + nonce + PKCE verifier, consumed once on callback (5 min TTL).
        await signIns.set(`sso:oidc:${state}`, { companyId: String(companyId), nonce, codeVerifier, redirect: sameOriginPath(req.query.redirect_url) }, 300);
        const loginHint = String(req.query.login_hint || '').trim();
        const url = client.authorizationUrl({
            scope: (cfg.oidc && cfg.oidc.scopes) || 'openid email profile',
            state,
            nonce,
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            ...(EMAIL.test(loginHint) ? { login_hint: loginHint } : {}),
        });
        return res.redirect(url);
    } catch (error) {
        logger.error(`oidcInitiate: ${error.message || error}`);
        return ssoFailed(res, cache.isUnavailable(error) ? 'retry' : 'initiate');
    }
};

/* GET /api/v2/sso/oidc/callback — validate, JIT-provision, establish session. */
exports.oidcCallback = async (req, res) => {
    try {
        const params = req.query || {};
        const cached = params.state ? await signIns.take(`sso:oidc:${params.state}`) : null; // taken once → replay protection
        if (!cached) return ssoFailed(res, 'state');
        const { companyId, nonce, codeVerifier, redirect } = cached;
        const cfg = await loadConfig(companyId);
        if (!cfg || cfg.provider !== 'oidc') return ssoFailed(res, 'config');
        const client = await buildClient(cfg);
        const tokenSet = await client.callback(REDIRECT_URI(), params, { state: params.state, nonce, code_verifier: codeVerifier });
        const id = extractIdentity(tokenSet.claims(), (cfg.oidc && cfg.oidc.claimMap) || {});
        if (!id.valid) return ssoFailed(res, 'identity');
        const uid = await ssoSignInUser({ companyId, cfg, identity: id });
        return finalizeSsoSession(req, res, uid, companyId, redirect);
    } catch (error) {
        if (error && error.code === SSO_NOT_ALLOWED) return ssoFailed(res, 'not_allowed');
        if (error && error.code === 'seat_limit') return ssoFailed(res, 'seat_limit');
        logger.error(`oidcCallback: ${error.message || error}`);
        return ssoFailed(res, cache.isUnavailable(error) ? 'retry' : 'callback');
    }
};
