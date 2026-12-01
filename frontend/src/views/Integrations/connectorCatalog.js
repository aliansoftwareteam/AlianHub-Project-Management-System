export const SIGN_IN = Object.freeze({ OAUTH: "oauth", TOKEN: "token" });
export const OTHER_CATEGORY = "other";
export const ALL_CATEGORIES = "all";

/* A provider the server adds later lands in "other" until it is given a category here. */
export const CATEGORY_OF = Object.freeze({
    google: "productivity",
    wisprflow: "productivity",
    slack: "communication",
    outlook: "communication",
    notion: "docs",
    dropbox: "files",
    github: "development",
    supabase: "development",
    hubspot: "sales",
    upwork: "work",
    canva: "design",
});

export const categoryOf = (provider) => CATEGORY_OF[provider] || OTHER_CATEGORY;

const ATTENTION = ["broken", "reauth_required"];
export const needsAttention = (row) => Boolean(row && row.connection && ATTENTION.includes(row.connection.status));

export const statusDot = (row) => (needsAttention(row) ? "ah-dot--warn" : "ah-dot--ok");

export const CONNECT_SETTINGS = Object.freeze(["allow", "approval", "block"]);

/* What a person's own card offers for an app their admin set (task 116): connect, ask, wait, or nothing. */
export const connectStateOf = (allowed) => {
    if (!allowed || allowed.may) return "connect";
    if (allowed.setting === "block") return "blocked";
    if (allowed.request === "pending") return "requested";
    return "request";
};

export const connectorRows = (data = {}) => {
    const held = new Map((data.connections || []).filter((conn) => conn && conn.connected).map((conn) => [conn.provider, conn]));
    const allowed = data.allowed || {};
    // A workspace's custom apps are listed, connected and reviewed on their own card (CustomServers.vue).
    const offered = (data.providers || []).filter((entry) => !entry.custom).map((entry) => ({
        provider: entry.provider,
        products: entry.products || [],
        signIn: entry.signIn || [],
        connection: held.get(entry.provider) || null,
        allowed: allowed[entry.provider] || null,
    }));
    return {
        mine: offered.filter((row) => row.connection),
        browse: offered.filter((row) => !row.connection),
        unavailable: (data.unavailable || []).map((entry) => ({ provider: entry.provider })),
    };
};

export const sortMine = (rows, nameOf) => [...rows].sort((a, b) => {
    const attention = Number(needsAttention(b)) - Number(needsAttention(a));
    return attention || String(nameOf(a.provider)).localeCompare(String(nameOf(b.provider)));
});

/* `textOf(row)` gives the words a person sees on the card: its name, its one line and its category. */
export const filterBrowse = (rows, { query = "", category = ALL_CATEGORIES } = {}, textOf = () => []) => {
    const words = String(query).trim().toLowerCase();
    return rows.filter((row) => {
        if (category !== ALL_CATEGORIES && categoryOf(row.provider) !== category) return false;
        return !words || textOf(row).some((text) => String(text || "").toLowerCase().includes(words));
    });
};

export const categoriesIn = (rows) => [...new Set(rows.map((row) => categoryOf(row.provider)))].sort();

export const initialsOf = (name) => String(name || "")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase() || "?";

export const takesToken = (row) => (row.signIn || []).includes(SIGN_IN.TOKEN);
export const takesOauth = (row) => (row.signIn || []).includes(SIGN_IN.OAUTH);

export const asksBeforeConnect = (row) => takesToken(row) || (takesOauth(row) && (row.products || []).length > 1);

export const PERMISSIONS = Object.freeze(["allow", "chat", "approval", "blocked"]);

/* A tool the server no longer lists is kept apart, so its permission survives if it comes back. */
export const groupTools = (tools = []) => ({
    read: tools.filter((tool) => !tool.gone && tool.access === "read"),
    write: tools.filter((tool) => !tool.gone && tool.access !== "read"),
    gone: tools.filter((tool) => tool.gone),
});
