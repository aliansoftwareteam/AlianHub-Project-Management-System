export const HOST = 'https://hub.example.com';

export const CONTEXT = Object.freeze({
    companyId: 'c00000000000000000000001', projectId: null, userId: 'a00000000000000000000001', locale: 'en', theme: 'light',
    pluginId: 'my-app', permissions: ['tasks:read'], appVersion: '15.2.0',
});

/** A window inside AlianHub. `sent` is what the app posted to its parent, `hear` a message that arrives. */
export function createPage() {
    const listeners = new Map();
    const sent = [];
    const parent = { postMessage: (message, target) => sent.push({ ...structuredClone(message), target }) };
    const page = {
        parent,
        document: { documentElement: {} },
        addEventListener: (type, listener) => listeners.set(type, [...(listeners.get(type) || []), listener]),
    };
    const emit = (type, event) => (listeners.get(type) || []).forEach((listener) => listener(event));
    return {
        page,
        sent,
        emit,
        hear: (action, payload, { source = parent, origin = HOST } = {}) => emit('message', { source, origin, data: { type: `alianhub:v1:${action}`, payload } }),
        sentOf: (action) => sent.filter(({ type }) => type === `alianhub:v1:${action}`),
    };
}
