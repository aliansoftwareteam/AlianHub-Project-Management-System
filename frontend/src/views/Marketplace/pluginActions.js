import { ref } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from 'vue-i18n';
import { useToast } from 'vue-toast-notification';
import { apiRequest } from '@/services';

const manifestOf = (entry) => ({
    id: entry.pluginId,
    name: entry.name,
    version: entry.latestVersion,
    description: entry.description,
    author: entry.author,
    icon: entry.icon,
    category: entry.category,
    pluginType: entry.pluginType || 'feature',
    permissions: entry.permissions,
    entryPoints: entry.entryPoints,
    projectToggle: entry.projectToggle,
    minAppVersion: entry.minAppVersion,
    sidebar: entry.sidebar || null,
    settingsPanel: entry.settingsPanel || null,
    widgets: entry.widgets || [],
    hooks: entry.hooks || [],
    appUrl: entry.appUrl || '',
});

/* Each write puts the server's answer straight into the store; other tabs hear of it through pluginsChanged. */
export function usePluginActions() {
    const store = useStore();
    const { t } = useI18n();
    const $toast = useToast();
    const busy = ref('');

    const upsert = (plugin) => { if (plugin?.pluginId) store.commit('plugins/UPSERT_PLUGIN', plugin); };

    async function run(kind, request, apply) {
        if (busy.value) return false;
        busy.value = kind;
        try {
            const res = await request();
            apply(res?.data?.data);
            return true;
        } catch (error) {
            $toast.error(error?.response?.data?.statusText || t('Marketplace.action_failed'), { position: 'top-right' });
            return false;
        } finally {
            busy.value = '';
        }
    }

    return {
        busy,
        install: (entry) => run('install', () => apiRequest('post', '/api/v2/plugins/install', { manifest: manifestOf(entry) }), upsert),
        activate: (pluginId) => run('activate', () => apiRequest('post', `/api/v2/plugins/${pluginId}/activate`), upsert),
        deactivate: (pluginId) => run('deactivate', () => apiRequest('post', `/api/v2/plugins/${pluginId}/deactivate`), upsert),
        uninstall: (pluginId) => run('uninstall', () => apiRequest('post', `/api/v2/plugins/${pluginId}/uninstall`), () => store.commit('plugins/REMOVE_PLUGIN', pluginId)),
        saveConfig: (pluginId, config) => run('config', () => apiRequest('put', `/api/v2/plugins/${pluginId}/config`, { config }), upsert),
    };
}
