import { ref } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from 'vue-i18n';
import { useToast } from 'vue-toast-notification';
import { apiRequest } from '@/services';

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
            if (kind === 'update') store.dispatch('plugins/fetchPlugins');
            return false;
        } finally {
            busy.value = '';
        }
    }

    return {
        busy,
        install: (entry) => run('install', () => apiRequest('post', '/api/v2/plugins/install', { pluginId: entry.pluginId }), upsert),
        activate: (pluginId) => run('activate', () => apiRequest('post', `/api/v2/plugins/${pluginId}/activate`), upsert),
        deactivate: (pluginId) => run('deactivate', () => apiRequest('post', `/api/v2/plugins/${pluginId}/deactivate`), upsert),
        uninstall: (pluginId) => run('uninstall', () => apiRequest('post', `/api/v2/plugins/${pluginId}/uninstall`), () => store.commit('plugins/REMOVE_PLUGIN', pluginId)),
        update: (pluginId, acceptedPermissions) => run('update', () => apiRequest('post', `/api/v2/plugins/${pluginId}/update`, { acceptedPermissions }), ({ plugin }) => {
            upsert({ ...plugin, update: null });
            $toast.success(t('Marketplace.updated_to', { version: plugin.version }), { position: 'top-right' });
        }),
        saveConfig: (pluginId, config) => run('config', () => apiRequest('put', `/api/v2/plugins/${pluginId}/config`, { config }), (plugin) => {
            upsert(plugin);
            $toast.success(t('Marketplace.settings_saved'), { position: 'top-right' });
        }),
    };
}
