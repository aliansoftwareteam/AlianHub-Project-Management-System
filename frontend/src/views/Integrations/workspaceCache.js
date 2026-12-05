import { ref } from "vue";

/* What the Workspace tab has read, held per company until the page reloads, so going back to the tab does not ask
 * the server again. A section's own changes go through the same refs, so what is held stays current. */
const refs = new Map();
const loaded = new Set();

const keyOf = (part) => `${localStorage.getItem("selectedCompany") || ""}:${part}`;

export const keptRef = (part, initial) => {
    const key = keyOf(part);
    if (!refs.has(key)) refs.set(key, ref(initial));
    return refs.get(key);
};

export const isLoaded = (part) => loaded.has(keyOf(part));
export const markLoaded = (part) => { loaded.add(keyOf(part)); };

export const forgetWorkspace = () => {
    refs.clear();
    loaded.clear();
};
