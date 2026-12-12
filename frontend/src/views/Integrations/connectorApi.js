import { apiRequest } from "@/services";
import * as env from "@/config/env";
import { forgetConnectors } from "./connectorCache";
import { openConsent } from "./consentPopup";

export class ConnectorRequestError extends Error {
    constructor(message, code) {
        super(message || "");
        this.name = "ConnectorRequestError";
        this.code = code || "";
    }
}

/* The server's own words are kept as the message; a caller shows its translated fallback when there are none. */
const send = async (method, url, body) => {
    let res;
    try {
        res = await apiRequest(method, url, body);
    } catch (error) {
        const answer = error?.response?.data || {};
        throw new ConnectorRequestError(answer.statusText, answer.code);
    }
    if (!res?.data?.status) throw new ConnectorRequestError(res?.data?.statusText, res?.data?.code);
    // A change can alter what any connector's page shows, so the pages kept until reload are read again.
    if (method !== "get") forgetConnectors();
    return res.data.data;
};

const base = () => env.CONNECTORS;
const withVars = (vars) => (vars && Object.keys(vars).length ? { vars } : {});

export const connectorApi = {
    list: () => send("get", base()),
    detail: (provider) => send("get", `${base()}/catalog/${encodeURIComponent(provider)}`),
    connect: (provider, products, vars = {}) => send("post", `${base()}/${provider}/connect`, { products, ...withVars(vars) }),
    complete: (provider, state, code) => send("post", `${base()}/${provider}/complete`, { state, code }),
    saveToken: (provider, token, vars = {}) => send("post", `${base()}/${provider}/token`, { token, ...withVars(vars) }),
    setProducts: (connectionId, products) => send("put", `${base()}/connections/${connectionId}/products`, { products }),
    disconnect: (connectionId) => send("delete", `${base()}/connections/${connectionId}`),
    connectionTools: (connectionId, fresh = false) => send("get", `${base()}/connections/${connectionId}/tools${fresh ? "?fresh=1" : ""}`),
    policies: () => send("get", `${base()}/role-policies`),
    setRolePolicy: (provider, roleType, setting) => send("put", `${base()}/role-policies/${provider}`, { roleType, setting }),
    policyPeople: (provider) => send("get", `${base()}/role-policies/${provider}/people`),
    setPersonPolicy: (provider, userId, setting) => send("put", `${base()}/role-policies/${provider}/people/${userId}`, { setting }),
    requestConnect: (provider) => send("post", `${base()}/${provider}/connect-request`),
    connectRequests: () => send("get", `${base()}/connect-requests`),
    decideRequest: (id, decision) => send("put", `${base()}/connect-requests/${id}`, { decision }),
    decideServer: (serverId, decision) => send("put", `${base()}/servers/${serverId}/approval`, { decision }),
    setTools: (connectionId, keys, permission) => send("put", `${base()}/connections/${connectionId}/tools`, { keys, permission }),
    setTool: (connectionId, key, change) => send("put", `${base()}/connections/${connectionId}/tools/${encodeURIComponent(key)}`, change),
};

/* What the Connectors screens last read, kept for the session so reopening a tab shows it at once while a fresh read
 * comes in behind it. Each entry belongs to one workspace and person; another one never sees it. */
const seen = new Map();
export const seenOf = (name, key) => {
    const hit = seen.get(name);
    return hit && hit.key === key ? hit.value : null;
};
export const keepSeen = (name, key, value) => {
    seen.set(name, { key, value, at: Date.now() });
};
export const seenWithin = (name, key, ms) => {
    const hit = seen.get(name);
    return Boolean(hit && hit.key === key && Date.now() - hit.at < ms);
};

/* The provider sends the browser back to the Connectors tab; this names the connector page to go on to. */
const RETURN_KEY = "ah.connector.return";
export const rememberReturn = (provider) => window.sessionStorage.setItem(RETURN_KEY, provider);
export const takeReturn = () => {
    const provider = window.sessionStorage.getItem(RETURN_KEY) || "";
    window.sessionStorage.removeItem(RETURN_KEY);
    return provider;
};

export const goToConsent = (url, provider) => openConsent(url, provider);

/* What the server registered, so no screen calls a route this install does not have. */
export const readCatalogFlags = async (key) => {
    const res = await apiRequest("get", `${env.INTEGRATIONS}/catalog`);
    const body = res?.data || {};
    const fresh = {
        registry: body.status === true && body.registryConnectors === true,
        limits: body.status === true && body.connectorLimits === true,
        requested: body.status === true && Array.isArray(body.connectors) ? body.connectors : []
    };
    keepSeen("catalog", key, fresh);
    return fresh;
};
