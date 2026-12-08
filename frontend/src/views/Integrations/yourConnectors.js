import { needsAttention } from "./connectorCatalog";

export const YOURS_ON_TAB = 4;
export const KIND = Object.freeze({ ALL: "all", BUILTIN: "builtin", CUSTOM: "custom" });

const hostOf = (url) => {
    try {
        return new URL(String(url)).hostname;
    } catch (e) {
        return "";
    }
};

/* One list of what a person holds: the built-in connections and the custom apps they have connected. */
export const yourItems = ({ mine = [], servers = [], nameOf = (provider) => provider }) => {
    const builtIn = mine.map((row) => ({
        key: row.provider,
        provider: row.provider,
        name: nameOf(row.provider),
        custom: false,
        addedByMe: false,
        detail: (row.connection.account && row.connection.account.label) || "",
        connectionId: row.connection.connectionId,
        status: row.connection.status,
        attention: needsAttention(row),
        row,
    }));
    const custom = servers.filter((s) => s.connection && s.connection.connected).map((s) => ({
        key: s.provider,
        provider: s.provider,
        name: s.name,
        icon: s.icon || "",
        custom: true,
        addedByMe: s.addedByMe === true,
        serverId: s.serverId,
        mayRemove: s.mayManage === true && !s.mayDecide,
        detail: hostOf(s.url),
        connectionId: s.connection.connectionId,
        status: s.connection.status,
        attention: s.connection.status !== "connected",
    }));
    return [...builtIn, ...custom].sort((a, b) => Number(b.attention) - Number(a.attention) || a.name.localeCompare(b.name));
};

export const filterYours = (items, { query = "", kind = KIND.ALL, addedByMe = false } = {}) => {
    const words = String(query).trim().toLowerCase();
    return items.filter((item) => (kind === KIND.ALL || item.custom === (kind === KIND.CUSTOM))
        && (!addedByMe || item.addedByMe)
        && (!words || `${item.name} ${item.detail}`.toLowerCase().includes(words)));
};
