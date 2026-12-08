export const SIGN_IN = Object.freeze({ OAUTH: "oauth", TOKEN: "token", NONE: "none" });
export const OTHER_CATEGORY = "other";
export const ALL_CATEGORIES = "all";

/* A provider the server adds later lands in "other" until it is given a category here. */
export const CATEGORY_OF = Object.freeze({
    google: "productivity",
    wisprflow: "productivity",
    slack: "communication",
    notion: "docs",
    dropbox: "files",
    github: "development",
    supabase: "development",
    hubspot: "sales",
    upwork: "work",
    canva: "design",
    granola: "productivity",
    fireflies: "productivity",
    miro: "design",
    lucid: "design",
    gitlab: "development",
    railway: "development",
    cloudflare: "development",
    webflow: "development",
    neon: "development",
    postman: "development",
    huggingface: "development",
    wix: "development",
    posthog: "analytics",
    mixpanel: "analytics",
    amplitude: "analytics",
    attio: "sales",
    klaviyo: "marketing",
    ahrefs: "marketing",
    jotform: "marketing",
    gmail: "communication",
    googledocs: "docs",
    googlesheets: "productivity",
    googleslides: "productivity",
    googletasks: "productivity",
    vercel: "development",
    render: "development",
    zoom: "communication",
    microsoft_learn: "development",
    context7: "development",
    n8n: "automation",
    zapier: "automation",
    make: "automation",
    zoho_mail: "communication",
    zoho_crm: "sales",
    exa: "research",
    firecrawl: "research",
});

export const categoryOf = (provider) => CATEGORY_OF[provider] || OTHER_CATEGORY;

/* Browse shows apps in the sections and order of UPDATED_CONNECTORS_LIST.md; apps from before that list join the
 * section they fit, and the rest (custom ones too) close the screen under "more". */
export const MORE_GROUP = "more";
export const BROWSE_GROUPS = Object.freeze([
    { key: "google", providers: ["gmail", "googledocs", "googlesheets", "googleslides", "googletasks", "google"] },
    { key: "microsoft", providers: ["microsoft_learn"] },
    { key: "meetings", providers: ["zoom", "zoho_mail", "granola", "fireflies", "slack", "wisprflow"] },
    { key: "design", providers: ["miro", "lucid", "canva"] },
    { key: "development", providers: ["gitlab", "vercel", "railway", "cloudflare", "webflow", "neon", "postman", "context7", "huggingface", "render", "wix", "github", "supabase"] },
    { key: "analytics", providers: ["posthog", "mixpanel", "amplitude"] },
    { key: "sales", providers: ["zoho_crm", "attio", "hubspot"] },
    { key: "marketing", providers: ["klaviyo", "ahrefs", "jotform"] },
    { key: "automation", providers: ["zapier", "make", "n8n"] },
    { key: "research", providers: ["firecrawl", "exa"] },
]);

const GROUP_OF = new Map(BROWSE_GROUPS.flatMap((group) => group.providers.map((provider, at) => [provider, { key: group.key, at }])));
export const groupOf = (provider) => (GROUP_OF.get(provider) || { key: MORE_GROUP }).key;

/* Sections with at least one row, in list order; rows keep the list's order, and "more" goes by name. */
export const groupBrowse = (rows, nameOf = (provider) => provider) => {
    const keys = [...BROWSE_GROUPS.map((group) => group.key), MORE_GROUP];
    const at = (provider) => (GROUP_OF.get(provider) || { at: Infinity }).at;
    return keys
        .map((key) => ({ key, rows: rows.filter((row) => groupOf(row.provider) === key) }))
        .filter((group) => group.rows.length)
        .map((group) => ({
            ...group,
            rows: [...group.rows].sort((a, b) => (at(a.provider) - at(b.provider)) || String(nameOf(a.provider)).localeCompare(String(nameOf(b.provider)))),
        }));
};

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
        vars: entry.vars || [],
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

export const takesNone = (row) => (row.signIn || []).includes(SIGN_IN.NONE);
/* An address the server already knows from the person's other connection to the same server is not asked again. */
export const asksAddress = (row) => (row.vars || []).some((spec) => !spec.known);

export const asksBeforeConnect = (row) => takesToken(row) || takesNone(row) || asksAddress(row) || (takesOauth(row) && (row.products || []).length > 1);

export const PERMISSIONS = Object.freeze(["allow", "chat", "approval", "blocked"]);

/* A tool the server no longer lists is kept apart, so its permission survives if it comes back. */
export const groupTools = (tools = []) => ({
    read: tools.filter((tool) => !tool.gone && tool.access === "read"),
    write: tools.filter((tool) => !tool.gone && tool.access !== "read"),
    gone: tools.filter((tool) => tool.gone),
});
