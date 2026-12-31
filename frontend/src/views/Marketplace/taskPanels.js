import { computed, ref, watch, unref } from 'vue';
import { useStore } from 'vuex';
import { apiRequest } from '@/services';
import { firstPartyTaskPanelOf } from './firstPartyApps';

export const TAB_PREFIX = 'plugin:';
export const tabIdOf = (pluginId) => `${TAB_PREFIX}${pluginId}`;
export const pluginIdOfTab = (tabId) => (typeof tabId === 'string' && tabId.startsWith(TAB_PREFIX) ? tabId.slice(TAB_PREFIX.length) : null);

/* A panel the browser can draw: an app URL to frame, or a first-party component. */
export const canDrawPanel = (plugin) => Boolean(plugin?.entryPoints?.taskPanel?.url || firstPartyTaskPanelOf(plugin?.pluginId));

/*
 * The task tabs of active apps for one project. An app an admin switched off in that project has no tab;
 * until its setting is read, the tab waits rather than flashing in and out.
 */
export function useTaskPanelTabs(projectIdRef) {
    const store = useStore();
    const enabledIn = ref({});

    const panels = computed(() => (store.getters['plugins/taskPanels'] || []).filter(canDrawPanel));

    async function readSettings() {
        const projectId = unref(projectIdRef);
        const toggled = panels.value.filter((p) => p.projectToggle);
        if (!projectId || !toggled.length) {
            enabledIn.value = {};
            return;
        }
        const entries = await Promise.all(toggled.map(async (p) => {
            try {
                const res = await apiRequest('get', `/api/v2/plugins/${encodeURIComponent(p.pluginId)}/projects/${encodeURIComponent(projectId)}`);
                return [p.pluginId, res?.data?.data?.enabled !== false];
            } catch {
                return [p.pluginId, false];
            }
        }));
        if (unref(projectIdRef) === projectId) enabledIn.value = Object.fromEntries(entries);
    }

    watch(
        () => [unref(projectIdRef), store.getters['plugins/projectToggleTick'], panels.value.map((p) => `${p.pluginId}:${p.projectToggle ? 1 : 0}`).join()],
        readSettings,
        { immediate: true },
    );

    return computed(() => panels.value
        .filter((p) => !p.projectToggle || enabledIn.value[p.pluginId] === true)
        .map((p) => ({ id: tabIdOf(p.pluginId), label: p.entryPoints.taskPanel.label, plugin: p })));
}
