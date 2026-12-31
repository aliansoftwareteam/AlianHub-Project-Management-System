import { apiRequest } from '@/services';

export default {
    namespaced: true,
    state: () => ({
        list: [],
        loaded: false,
        loadFailed: false,
        projectToggleTick: 0,
        dataChange: null,
    }),
    getters: {
        allPlugins: (state) => state.list,
        activePlugins: (state) => state.list.filter((p) => p.status === 'active'),
        pluginById: (state) => (id) => state.list.find((p) => p.pluginId === id) || null,
        featurePlugins: (state) => state.list.filter((p) => p.status === 'active' && (p.pluginType || 'feature') === 'feature'),
        appPlugins: (state) => state.list.filter((p) => p.status === 'active' && p.pluginType === 'app'),
        sidebarItems: (state) => state.list
            .filter((p) => p.status === 'active' && p.sidebar)
            .map((p) => ({
                pluginId: p.pluginId,
                pluginType: p.pluginType || 'feature',
                icon: p.sidebar.icon || p.icon || 'extension',
                label: p.sidebar.label || p.name,
                name: p.name,
            })),
        installedApps: (_state, getters) => getters.appPlugins.map((p) => ({
            pluginId: p.pluginId,
            icon: p.sidebar?.icon || p.icon || 'extension',
            label: p.sidebar?.label || p.name,
            description: p.description || '',
        })),
        featureSidebarItems: (_state, getters) => getters.sidebarItems.filter((p) => p.pluginType !== 'app'),
        widgetPlugins: (state) => state.list
            .filter((p) => p.status === 'active' && p.widgets?.length)
            .flatMap((p) => p.widgets.map((w) => ({
                pluginId: p.pluginId,
                pluginName: p.name,
                pluginIcon: p.icon,
                ...w,
            }))),
        updateAvailable: (state) => state.list.filter((p) => p.status !== 'uninstalled' && p.update?.compatible),
        updateFor: (state) => (id) => state.list.find((p) => p.pluginId === id)?.update || null,
        settingsPlugins: (state) => state.list.filter((p) => p.status === 'active' && p.settingsPanel),
        loaded: (state) => state.loaded,
        loadFailed: (state) => state.loadFailed,
        projectToggleTick: (state) => state.projectToggleTick,
        dataChange: (state) => state.dataChange,
        taskPanels: (state) => state.list.filter((p) => p.status === 'active' && p.entryPoints?.taskPanel?.label),
    },
    mutations: {
        SET_PLUGINS(state, plugins) {
            state.list = plugins;
            state.loaded = true;
            state.loadFailed = false;
        },
        SET_LOAD_FAILED(state) {
            state.loaded = true;
            state.loadFailed = true;
        },
        UPSERT_PLUGIN(state, plugin) {
            const idx = state.list.findIndex((p) => p.pluginId === plugin.pluginId);
            if (idx >= 0) {
                // Write routes answer with the bare row; the update the list was told about still stands.
                state.list.splice(idx, 1, 'update' in plugin ? plugin : { ...plugin, update: state.list[idx].update ?? null });
            } else {
                state.list.push(plugin);
            }
        },
        REMOVE_PLUGIN(state, pluginId) {
            state.list = state.list.filter((p) => p.pluginId !== pluginId);
        },
        BUMP_PROJECT_TOGGLES(state) {
            state.projectToggleTick += 1;
        },
        DATA_CHANGED(state, { pluginId, key }) {
            state.dataChange = { pluginId, key, tick: (state.dataChange?.tick || 0) + 1 };
        },
    },
    actions: {
        async fetchPlugins({ commit }) {
            try {
                const res = await apiRequest('get', '/api/v2/plugins');
                commit('SET_PLUGINS', res?.data?.data || []);
            } catch {
                commit('SET_LOAD_FAILED');
            }
        },
        handlePluginEvent({ commit, dispatch }, data) {
            if (!data) return;
            if (data.action === 'project_toggled') {
                commit('BUMP_PROJECT_TOGGLES');
                return;
            }
            if (data.action === 'data_changed' && data.pluginId) {
                commit('DATA_CHANGED', { pluginId: data.pluginId, key: data.key });
                return;
            }
            if (data.action === 'uninstalled' && data.pluginId) {
                commit('REMOVE_PLUGIN', data.pluginId);
                return;
            }
            return dispatch('fetchPlugins');
        },
    },
};
