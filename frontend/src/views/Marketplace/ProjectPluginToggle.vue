<template>
    <div class="pt-wrap">
        <h3 class="pt-title">{{ $t('Marketplace.manage_plugins') }}</h3>
        <CardSkeleton v-if="loading" :rows="3" data-test="pt-loading" />
        <EmptyState
            v-else-if="failed"
            compact
            data-test="pt-load-failed"
            :title="$t('Marketplace.load_failed_title')"
            :message="$t('Marketplace.toggle_load_failed')"
            :action-label="$t('Marketplace.retry')"
            @action="retry"
        />
        <EmptyState v-else-if="!plugins.length" compact data-test="pt-empty" :message="$t('Marketplace.no_project_plugins')" />
        <template v-else>
            <div class="pt-list">
                <div v-for="p in plugins" :key="p.pluginId" class="pt-row" :data-test="`pt-row-${p.pluginId}`">
                    <PluginIcon :icon="p.icon || 'extension'" size="sm" colored />
                    <span class="pt-name">{{ p.name }}</span>
                    <label class="pt-toggle" :title="toggleState[p.pluginId] !== false ? $t('Marketplace.enabled_for_project') : $t('Marketplace.disabled_for_project')">
                        <input type="checkbox" :aria-label="$t('Marketplace.toggle_project')" :checked="toggleState[p.pluginId] !== false" :disabled="!canManage" @change="toggle(p.pluginId, $event.target.checked)" />
                        <span class="pt-slider"></span>
                    </label>
                </div>
            </div>
            <p v-if="!canManage" class="pt-notice">{{ $t('Marketplace.admin_only') }}</p>
        </template>
    </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { useI18n } from 'vue-i18n';
import { useToast } from 'vue-toast-notification';
import { apiRequest } from '@/services';
import PluginIcon from './PluginIcon.vue';
import CardSkeleton from '@/components/atom/CardSkeleton/CardSkeleton.vue';
import EmptyState from '@/components/atom/EmptyState/EmptyState.vue';
import { useCanManagePlugins } from './pluginAccess';

const props = defineProps({
    projectId: { type: String, required: true },
});

const store = useStore();
const { t } = useI18n();
const $toast = useToast();
const canManage = useCanManagePlugins();
const plugins = computed(() =>
    store.getters['plugins/activePlugins'].filter((p) => p.projectToggle)
);
const toggleState = ref({});
const fetching = ref(false);
const togglesFailed = ref(false);
const loading = computed(() => !store.getters['plugins/loaded'] || (fetching.value && !Object.keys(toggleState.value).length));
const failed = computed(() => store.getters['plugins/loadFailed'] || togglesFailed.value);

async function fetchToggles() {
    if (!plugins.value.length) return;
    fetching.value = true;
    togglesFailed.value = false;
    try {
        const entries = await Promise.all(plugins.value.map(async (p) => {
            const res = await apiRequest('get', `/api/v2/plugins/${p.pluginId}/projects/${props.projectId}`);
            return [p.pluginId, res?.data?.data?.enabled !== false];
        }));
        toggleState.value = Object.fromEntries(entries);
    } catch {
        togglesFailed.value = true;
    }
    fetching.value = false;
}

function retry() {
    if (store.getters['plugins/loadFailed']) store.dispatch('plugins/fetchPlugins');
    else fetchToggles();
}

async function toggle(pluginId, enabled) {
    toggleState.value = { ...toggleState.value, [pluginId]: enabled };
    try {
        await apiRequest('put', `/api/v2/plugins/${pluginId}/projects/${props.projectId}`, { enabled });
    } catch (error) {
        toggleState.value = { ...toggleState.value, [pluginId]: !enabled };
        $toast.error(error?.response?.data?.statusText || t('Marketplace.action_failed'), { position: 'top-right' });
    }
}

watch(() => [props.projectId, store.getters['plugins/projectToggleTick'], plugins.value.map((p) => p.pluginId).join()], fetchToggles, { immediate: true });
</script>

<style scoped>
.pt-wrap { padding: 16px 24px; max-width: 640px; }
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
