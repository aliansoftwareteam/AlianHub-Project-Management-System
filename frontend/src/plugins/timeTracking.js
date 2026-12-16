export const TIME_PLUGIN = 'alianhub-time-tracking';
export const TIME_DASH_CARDS = Object.freeze(['MyTimeCard', 'TeamLoggedVsEtaCard']);

export const isTimeDashCard = (componentId) => TIME_DASH_CARDS.includes(componentId);

/* Until the plugin list has loaded, and if it cannot load, time tracking counts as on: the server refuses it when it is off. */
export function timeTrackingOn(state) {
    if (!state.loaded || state.loadFailed) return true;
    const plugin = state.list.find((p) => p.pluginId === TIME_PLUGIN);
    return Boolean(plugin) && plugin.status === 'active';
}

export async function timeTrackingGuard(to) {
    const { default: store } = await import('@/store');
    if (!store.getters['plugins/loaded']) await Promise.resolve(store.dispatch('plugins/fetchPlugins')).catch(() => null);
    if (store.getters['plugins/timeTrackingOn']) return true;
    return { name: 'PluginPage', params: { cid: to.params.cid, pluginId: TIME_PLUGIN } };
}
