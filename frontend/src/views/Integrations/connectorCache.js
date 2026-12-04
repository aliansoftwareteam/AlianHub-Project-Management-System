/* What a connector's page has read (its detail and its connection's tool list), held per company until the page
 * reloads, so opening the page again or switching its tabs does not ask the server or the app's MCP server again. */
const details = new Map();
const listings = new Map();

const keyOf = (part) => `${localStorage.getItem("selectedCompany") || ""}:${part}`;

export const keptDetail = (provider) => details.get(keyOf(provider)) || null;
export const keepDetail = (provider, detail) => { details.set(keyOf(provider), detail); };

export const keptListing = (connectionId) => listings.get(keyOf(connectionId)) || null;
export const keepListing = (connectionId, listing) => { listings.set(keyOf(connectionId), listing); };

export const forgetConnectors = () => {
    details.clear();
    listings.clear();
};
