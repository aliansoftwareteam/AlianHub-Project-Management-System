import { apiRequest } from "@/services";
import * as env from "@/config/env";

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
    return res.data.data;
};

const base = () => env.CONNECTORS;

export const connectorApi = {
    list: () => send("get", base()),
    detail: (provider) => send("get", `${base()}/catalog/${encodeURIComponent(provider)}`),
    connect: (provider, products) => send("post", `${base()}/${provider}/connect`, { products }),
    complete: (provider, state, code) => send("post", `${base()}/${provider}/complete`, { state, code }),
    saveToken: (provider, token) => send("post", `${base()}/${provider}/token`, { token }),
    setProducts: (connectionId, products) => send("put", `${base()}/connections/${connectionId}/products`, { products }),
    disconnect: (connectionId) => send("delete", `${base()}/connections/${connectionId}`),
    connectionTools: (connectionId) => send("get", `${base()}/connections/${connectionId}/tools`),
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

/* The provider sends the browser back to the Connectors tab; this names the connector page to go on to. */
const RETURN_KEY = "ah.connector.return";
export const rememberReturn = (provider) => window.sessionStorage.setItem(RETURN_KEY, provider);
export const takeReturn = () => {
    const provider = window.sessionStorage.getItem(RETURN_KEY) || "";
    window.sessionStorage.removeItem(RETURN_KEY);
    return provider;
};

export const goToConsent = (url) => { if (url) window.location.assign(url); };
