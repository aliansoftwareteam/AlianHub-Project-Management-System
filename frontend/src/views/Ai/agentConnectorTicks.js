/* The agent's ticks in one order, so the form compares like with like and a save sends only what the user changed. */
export const ticksOf = (connectors) => (Array.isArray(connectors) ? connectors : [])
    .filter((entry) => entry && entry.provider && Array.isArray(entry.tools) && entry.tools.length)
    .map((entry) => ({ provider: String(entry.provider), tools: [...new Set(entry.tools.map(String))].sort() }))
    .sort((a, b) => a.provider.localeCompare(b.provider));

export const toolsTicked = (connectors, provider) => ticksOf(connectors).find((entry) => entry.provider === provider)?.tools || [];

const replaced = (connectors, provider, tools) => ticksOf([...ticksOf(connectors).filter((entry) => entry.provider !== provider), { provider, tools }]);

/* Ticks on tools the app does not offer now: its connection is gone or broken, or the tool is blocked, asks first or was dropped. */
export const ticksOutOfReach = (connectors, app) => toolsTicked(connectors, app.provider).filter((key) => !app.tools.some((tool) => tool.key === key));

/* Ticking an app ticks its reads, or its writes when it has no reads: a write waits for approval each time, so it
 * is ticked on purpose. Unticking an app clears all its tools. */
export const withProvider = (connectors, app, on) => {
    if (!on) return replaced(connectors, app.provider, []);
    const reads = app.tools.filter((tool) => tool.kind === "read").map((tool) => tool.key);
    return replaced(connectors, app.provider, [...ticksOutOfReach(connectors, app), ...(reads.length ? reads : app.tools.map((tool) => tool.key))]);
};

export const withTool = (connectors, provider, key, on) => {
    const current = toolsTicked(connectors, provider);
    return replaced(connectors, provider, on ? [...current, key] : current.filter((ticked) => ticked !== key));
};

export const withoutTools = (connectors, provider, keys) => replaced(connectors, provider, toolsTicked(connectors, provider).filter((key) => !keys.includes(key)));

export const tickCount = (connectors) => ticksOf(connectors).reduce((n, entry) => n + entry.tools.length, 0);

/* Ticks on an app this workspace does not offer now stay on the agent, so switching the app back on restores them. */
export const notOffered = (connectors, offered) => ticksOf(connectors).filter((entry) => !(offered || []).some((app) => app.provider === entry.provider));
