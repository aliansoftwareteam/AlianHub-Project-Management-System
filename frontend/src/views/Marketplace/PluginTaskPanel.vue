<template>
    <div class="plugin-tab" data-test="plugin-task-panel" :data-plugin="plugin.pluginId">
        <component :is="firstParty" v-if="firstParty" :task="task" :project-id="projectId" :plugin="plugin" />
        <div v-else-if="crashed" class="plugin-tab__failed">
            <p class="ah-small">{{ $t('TaskPanel.plugin_tab_failed', { name: plugin.name }) }}</p>
            <button type="button" class="ah-btn ah-btn--outline ah-btn--sm" data-test="plugin-task-panel-reload" @click="reload">{{ $t('TaskPanel.plugin_tab_reload') }}</button>
        </div>
        <iframe
            v-else-if="panelUrl"
            :key="frameKey"
            ref="frame"
            :src="panelUrl"
            class="plugin-tab__frame"
            :style="{ height: `${height}px` }"
            sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
            :title="$t('TaskPanel.plugin_tab_title', { name: plugin.name })"
            @load="onLoad"
        ></iframe>
    </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { useI18n } from 'vue-i18n';
import { apiRequest } from '@/services';
import { useAppVersion } from '@/composable/useAppVersion';
import { createPluginBridge } from './pluginBridge';
import { reportAppError } from './reportAppError';
import { firstPartyTaskPanelOf } from './firstPartyApps';

const MIN_HEIGHT = 320;
const MAX_HEIGHT = 2400;

const props = defineProps({
    plugin: { type: Object, required: true },
    task: { type: Object, required: true },
    projectId: { type: String, default: '' },
    companyId: { type: String, default: '' },
});

const router = useRouter();
const store = useStore();
const { locale } = useI18n();
const { version: appVersion } = useAppVersion();

const frame = ref(null);
const frameKey = ref(0);
const height = ref(MIN_HEIGHT);
const crashed = ref(false);

const firstParty = computed(() => firstPartyTaskPanelOf(props.plugin.pluginId));
const panelUrl = computed(() => props.plugin.entryPoints?.taskPanel?.url || '');
const taskId = computed(() => (props.task?._id ? String(props.task._id) : null));
const currentTheme = () => document.documentElement.getAttribute('data-theme') || 'light';

const context = () => ({
    companyId: props.companyId,
    projectId: props.projectId || null,
    userId: store.getters['settings/companyUserDetail']?.userId || localStorage.getItem('userId') || null,
    locale: locale.value,
    theme: currentTheme(),
    pluginId: props.plugin.pluginId,
    permissions: [...(props.plugin.permissions || [])],
    appVersion: appVersion.value,
    entryPoint: 'taskPanel',
    taskId: taskId.value,
});

/* Only a route of this workspace; anything else stays where it is. */
function navigate(path) {
    const target = router.resolve(path);
    if (!target.matched.length || String(target.name || '').startsWith('404') || target.params.cid !== props.companyId) return false;
    router.push(target.fullPath);
    return true;
}

const bridge = computed(() => (panelUrl.value ? createPluginBridge({
    plugin: { ...props.plugin, appUrl: panelUrl.value },
    target: () => frame.value?.contentWindow || null,
    context,
    callApi: (method, args) => apiRequest('post', `/api/v2/plugins/${encodeURIComponent(props.plugin.pluginId)}/bridge`, { method, args }).then((res) => res.data.data),
    navigate,
    resize: (h) => { height.value = Math.max(MIN_HEIGHT, h); },
    onError: () => { crashed.value = true; },
    reportError: (error) => reportAppError(props.plugin.pluginId, error),
    maxHeight: MAX_HEIGHT,
}) : null));

function onLoad() {
    height.value = MIN_HEIGHT;
    bridge.value?.sendInit();
}

function reload() {
    crashed.value = false;
    frameKey.value += 1;
}

const handleMessage = (event) => bridge.value?.handleMessage(event);
const sendContextChanged = () => bridge.value?.sendContextChanged();

watch([taskId, () => props.projectId, locale], sendContextChanged);
watch(() => store.getters['plugins/dataChange'], (change) => {
    if (change?.pluginId === props.plugin.pluginId) bridge.value?.sendDataChanged(change.key);
});

let themeObserver;
onMounted(() => {
    window.addEventListener('message', handleMessage);
    themeObserver = new MutationObserver(sendContextChanged);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
});

onBeforeUnmount(() => {
    window.removeEventListener('message', handleMessage);
    themeObserver?.disconnect();
});
</script>

<style scoped>
.plugin-tab { padding: var(--sp-2, 8px) 0; }
.plugin-tab__frame { display: block; width: 100%; border: 0; background: transparent; }
.plugin-tab__failed { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-2, 8px); padding: var(--sp-4, 16px) 0; color: var(--ink-2); }
</style>
