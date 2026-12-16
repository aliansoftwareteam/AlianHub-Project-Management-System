<template>
    <div v-if="plugins.length" class="pt-wrap">
        <h3 class="pt-title">{{ $t('Marketplace.manage_plugins') }}</h3>
        <div class="pt-list">
            <div v-for="p in plugins" :key="p.pluginId" class="pt-row">
                <PluginIcon :icon="p.icon || 'extension'" size="sm" colored />
                <span class="pt-name">{{ p.name }}</span>
                <label class="pt-toggle" :title="toggleState[p.pluginId] ? $t('Marketplace.enabled_for_project') : $t('Marketplace.disabled_for_project')">
                    <input type="checkbox" :checked="toggleState[p.pluginId] !== false" :disabled="!canManage" @change="toggle(p.pluginId, $event.target.checked)" />
                    <span class="pt-slider"></span>
                </label>
            </div>
        </div>
        <p v-if="!canManage" class="pt-notice">{{ $t('Marketplace.admin_only') }}</p>
    </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { apiRequest } from '@/services';
import PluginIcon from './PluginIcon.vue';
import { useCanManagePlugins } from './pluginAccess';

const props = defineProps({
    projectId: { type: String, required: true },
});

const store = useStore();
const canManage = useCanManagePlugins();
const plugins = computed(() =>
    store.getters['plugins/activePlugins'].filter((p) => p.projectToggle)
);
const toggleState = ref({});

async function fetchToggles() {
    const entries = await Promise.all(plugins.value.map(async (p) => {
        try {
            const res = await apiRequest('get', `/api/v2/plugins/${p.pluginId}/projects/${props.projectId}`);
            return [p.pluginId, res?.data?.data?.enabled !== false];
        } catch {
            return [p.pluginId, true];
        }
    }));
    toggleState.value = Object.fromEntries(entries);
}

async function toggle(pluginId, enabled) {
    toggleState.value = { ...toggleState.value, [pluginId]: enabled };
    try {
        await apiRequest('put', `/api/v2/plugins/${pluginId}/projects/${props.projectId}`, { enabled });
    } catch {
        toggleState.value = { ...toggleState.value, [pluginId]: !enabled };
    }
}

watch(() => [props.projectId, store.getters['plugins/projectToggleTick'], plugins.value.map((p) => p.pluginId).join()], fetchToggles, { immediate: true });
</script>

<style scoped>
.pt-wrap { padding: 16px 0; }
.pt-title { font-size: 14px; font-weight: 600; color: var(--ink); margin: 0 0 12px; }
.pt-list { display: flex; flex-direction: column; gap: 8px; }
.pt-row { display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; }
.pt-row :deep(.pi) { flex-shrink: 0; }
.pt-name { flex: 1; font-size: 13px; font-weight: 500; color: var(--ink); }
.pt-toggle { position: relative; display: inline-block; width: 36px; height: 20px; cursor: pointer; }
.pt-toggle input { opacity: 0; width: 0; height: 0; }
.pt-slider { position: absolute; inset: 0; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; transition: background 0.2s; }
.pt-slider::before { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; background: var(--ink-muted); border-radius: 50%; transition: transform 0.2s, background 0.2s; }
.pt-toggle input:checked + .pt-slider { background: var(--success-faint); border-color: var(--success); }
.pt-toggle input:disabled + .pt-slider { opacity: 0.5; cursor: not-allowed; }
.pt-notice { margin: 12px 0 0; font-size: 12px; color: var(--ink-muted); }
.pt-toggle input:checked + .pt-slider::before { transform: translateX(16px); background: var(--success); }
</style>
