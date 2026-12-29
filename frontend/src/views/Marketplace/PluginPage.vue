<template>
    <div class="ah-page pp-wrap">
        <div class="pp-topbar">
            <button class="pp-back" @click="goBack" :title="$t('Marketplace.back')" :aria-label="$t('Marketplace.back')">
                <span class="ah-mask-icon" :style="maskOf(backIcon)" aria-hidden="true"></span>
            </button>
            <h1 class="pp-title">{{ plugin?.name || $t('Marketplace.loading') }}</h1>
            <span v-if="plugin" class="pp-status-badge" :class="plugin.status">{{ $t('Marketplace.status_' + plugin.status) }}</span>
            <div v-if="plugin && plugin.status !== 'blocked'" class="pp-topbar-actions">
                <button v-if="isApp && activeTab !== 'app'" class="mp-btn mp-btn--sm" @click="activeTab = 'app'">
                    {{ $t('Marketplace.open_app') }}
                </button>
                <button v-if="plugin.status === 'active' && isApp" class="mp-btn mp-btn--outline mp-btn--sm" :class="{ active: isPinned }" @click="togglePin" :title="isPinned ? $t('Marketplace.unpin_sidebar') : $t('Marketplace.pin_sidebar')">
                    {{ isPinned ? $t('Marketplace.pinned_sidebar') : $t('Marketplace.pin_sidebar') }}
                </button>
                <button v-if="hasWebhook && canManage" class="mp-btn mp-btn--outline mp-btn--sm" :class="{ active: activeTab === 'webhooks' }" data-test="pp-webhooks-tab" @click="activeTab = activeTab === 'webhooks' ? (isApp ? 'app' : 'about') : 'webhooks'">
                    {{ $t('Marketplace.webhooks') }}
                </button>
                <button v-if="hasSettings && canManage" class="mp-btn mp-btn--outline mp-btn--sm" :class="{ active: activeTab === 'settings' }" @click="activeTab = activeTab === 'settings' ? (isApp ? 'app' : 'about') : 'settings'">
                    {{ $t('Marketplace.settings') }}
                </button>
            </div>
        </div>

        <div v-if="loading" class="pp-body" aria-busy="true" data-test="pp-loading"><CardSkeleton :rows="6" /></div>

        <EmptyState
            v-else-if="!plugin && loadFailed"
            data-test="pp-load-failed"
            :title="$t('Marketplace.load_failed_title')"
            :message="$t('Marketplace.load_failed_body')"
            :action-label="$t('Marketplace.retry')"
            @action="retryLoad"
        />

        <EmptyState
            v-else-if="!plugin"
            illustration="search"
            :title="$t('Marketplace.plugin_not_found')"
            :action-label="$t('Marketplace.back')"
            @action="goBack"
        />

        <EmptyState
            v-else-if="plugin.status === 'blocked'"
            data-test="pp-blocked"
            :title="$t('Marketplace.blocked_title', { name: plugin.name })"
            :message="$t('Marketplace.blocked_body', { reason: plugin.blockedReason || $t('Marketplace.blocked_no_reason') })"
            :action-label="canManage ? $t('Marketplace.uninstall') : ''"
            @action="confirming = plugin"
        />

        <EmptyState
            v-else-if="crashed"
            data-test="pp-crashed"
            :title="$t('Marketplace.app_crashed_title', { name: plugin.name })"
            :message="$t('Marketplace.app_crashed_body')"
            :action-label="$t('Marketplace.reload')"
            :secondary-label="canManage && plugin.status === 'active' ? $t('Marketplace.deactivate') : ''"
            @action="reloadApp"
            @secondary="deactivateCrashed"
        />

        <component :is="firstPartyApp" v-else-if="isApp && activeTab === 'app' && firstPartyApp" :key="appKey" />

        <div v-else-if="isApp && activeTab === 'app'" :key="appKey" class="pp-app-shell" :class="{ 'pp-app-shell--scroll': frameHeight }">
            <div v-if="plugin.appUrl" class="pp-iframe-wrap" :class="{ 'pp-iframe-wrap--sized': frameHeight }" :style="frameHeight ? { height: frameHeight + 'px' } : null">
                <iframe
                    ref="appFrame"
                    :src="plugin.appUrl"
                    class="pp-iframe"
                    sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
                    :title="plugin.name"
                    @load="onIframeLoad"
                ></iframe>
            </div>
            <div v-else class="pp-app-placeholder">
                <PluginIcon :icon="plugin.icon || 'extension'" size="xl" colored />
                <h2 class="pp-app-placeholder-title">{{ plugin.name }}</h2>
                <p class="pp-app-placeholder-desc">{{ $t('Marketplace.app_no_url') }}</p>
                <p class="pp-app-placeholder-hint">{{ $t('Marketplace.app_coming_soon') }}</p>
            </div>
        </div>

        <div v-else-if="activeTab === 'webhooks' && canManage && hasWebhook" class="pp-body">
            <PluginWebhooks :plugin="plugin" />
        </div>

        <div v-else-if="activeTab === 'settings' && canManage" class="pp-body">
            <div class="pp-settings">
                <div class="pp-card">
                    <h3 class="pp-card-title">{{ plugin.settingsPanel?.label ? $t(plugin.settingsPanel.label) : $t('Marketplace.settings') }}</h3>
                    <PluginSettingsForm v-if="typedSettings" :plugin="plugin" :busy="busy === 'config'" @save="saveTypedConfig" />
                    <div v-else class="pp-config-grid">
                        <div v-for="(value, key) in pluginConfig" :key="key" class="pp-config-row">
                            <label class="pp-config-label">{{ key }}</label>
                            <input class="ah-input pp-config-input" :value="value" @change="updateConfigField(key, $event.target.value)" />
                        </div>
                        <div v-if="!Object.keys(pluginConfig).length" class="pp-config-empty">
                            {{ $t('Marketplace.no_config') }}
                        </div>
                    </div>
                </div>

                <div v-if="plugin.hooks?.length" class="pp-card">
                    <h3 class="pp-card-title">{{ $t('Marketplace.event_hooks') }}</h3>
                    <div class="pp-hooks-list">
                        <span v-for="hook in plugin.hooks" :key="hook" class="pp-hook-badge">{{ hook }}</span>
                    </div>
                </div>

                <div class="pp-card pp-actions-card">
                    <button v-if="!typedSettings" class="mp-btn" @click="saveConfig">{{ $t('Marketplace.save_settings') }}</button>
                    <button v-if="plugin.status === 'active'" class="mp-btn mp-btn--outline" @click="handleDeactivate">
                        {{ $t('Marketplace.deactivate') }}
                    </button>
                    <button v-else class="mp-btn" @click="handleActivate">
                        {{ $t('Marketplace.activate') }}
                    </button>
                    <button class="mp-btn mp-btn--outline mp-btn--danger" @click="confirming = plugin">
                        {{ $t('Marketplace.uninstall') }}
                    </button>
                </div>
            </div>
        </div>

        <div v-else class="pp-body">
            <div class="pp-hero">
                <PluginIcon :icon="plugin.icon || 'extension'" size="xl" colored />
                <div class="pp-hero-info">
                    <h2 class="pp-name">{{ plugin.name }}</h2>
                    <p class="pp-desc">{{ plugin.description }}</p>
                    <span v-if="isApp" class="pp-type-badge app">{{ $t('Marketplace.type_app') }}</span>
                    <span v-else class="pp-type-badge feature">{{ $t('Marketplace.type_feature') }}</span>
                </div>
            </div>

            <div class="pp-card">
                <h3 class="pp-card-title">{{ $t('Marketplace.plugin_about') }}</h3>
                <div class="pp-meta-grid">
                    <div class="pp-meta-item">
                        <span class="pp-meta-label">{{ $t('Marketplace.status') }}</span>
                        <span class="pp-meta-value">
                            <span class="pp-dot" :class="plugin.status"></span>
                            {{ $t('Marketplace.status_' + plugin.status) }}
                        </span>
                    </div>
                    <div class="pp-meta-item">
                        <span class="pp-meta-label">{{ $t('Marketplace.version') }}</span>
                        <span class="pp-meta-value">v{{ plugin.version }}</span>
                    </div>
                    <div class="pp-meta-item">
                        <span class="pp-meta-label">{{ $t('Marketplace.category') }}</span>
                        <span class="pp-meta-value">{{ $t('Marketplace.cat_' + (plugin.category || 'other')) }}</span>
                    </div>
                    <div v-if="plugin.author" class="pp-meta-item">
                        <span class="pp-meta-label">{{ $t('Marketplace.by') }}</span>
                        <span class="pp-meta-value">{{ plugin.author }}</span>
                    </div>
                </div>
            </div>

            <div v-if="plugin.permissions?.length" class="pp-card">
                <h3 class="pp-card-title">{{ $t('Marketplace.permissions') }}</h3>
                <ul class="pp-perms">
                    <li v-for="perm in plugin.permissions" :key="perm">{{ perm }}</li>
                </ul>
            </div>

            <div v-if="plugin.widgets?.length" class="pp-card">
                <h3 class="pp-card-title">{{ $t('Marketplace.widgets') }}</h3>
                <div class="pp-widgets-list">
                    <div v-for="w in plugin.widgets" :key="w.key" class="pp-widget-item">
                        <PluginIcon icon="widgets" size="sm" />
                        <span>{{ w.label }}</span>
                    </div>
                </div>
            </div>

            <div v-if="canManage" class="pp-card pp-actions-card">
                <button v-if="plugin.status === 'active'" class="mp-btn mp-btn--outline" @click="handleDeactivate">
                    {{ $t('Marketplace.deactivate') }}
                </button>
                <button v-else class="mp-btn" @click="handleActivate">
                    {{ $t('Marketplace.activate') }}
                </button>
                <button class="mp-btn mp-btn--outline mp-btn--danger" @click="confirming = plugin">
                    {{ $t('Marketplace.uninstall') }}
                </button>
            </div>
        </div>
        <UninstallConfirm v-if="confirming" :plugin="confirming" :busy="busy === 'uninstall'" @confirm="confirmUninstall" @cancel="confirming = null" />
    </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, onErrorCaptured, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { maskOf } from '@/utils/iconMask';
import { isPluginPinned, togglePluginPin } from '@/components/organisms/Shell/shellState';
import PluginIcon from './PluginIcon.vue';
import { firstPartyAppOf } from './firstPartyApps';
import CardSkeleton from '@/components/atom/CardSkeleton/CardSkeleton.vue';
import EmptyState from '@/components/atom/EmptyState/EmptyState.vue';
import { useCanManagePlugins } from './pluginAccess';
import { usePluginActions } from './pluginActions';
import UninstallConfirm from './UninstallConfirm.vue';
import { createPluginBridge } from './pluginBridge';
import { reportAppError } from './reportAppError';
import PluginSettingsForm from './PluginSettingsForm.vue';
import PluginWebhooks from './PluginWebhooks.vue';
import { settingsFieldsOf } from '@pluginSettings';
import { apiRequest } from '@/services';
import { useI18n } from 'vue-i18n';
import { useAppVersion } from '@/composable/useAppVersion';

const route = useRoute();
const router = useRouter();
const store = useStore();
const canManage = useCanManagePlugins();
const actions = usePluginActions();
const { busy } = actions;
const confirming = ref(null);
const cid = computed(() => route.params.cid);
const pluginId = computed(() => route.params.pluginId);
const backIcon = new URL('@/assets/images/svg/back_arrow.svg', import.meta.url).href;

const plugin = computed(() => store.getters['plugins/pluginById'](pluginId.value));
const loading = computed(() => !store.getters['plugins/loaded']);
const loadFailed = computed(() => store.getters['plugins/loadFailed']);
const crashed = ref(false);
const appKey = ref(0);
const appFrame = ref(null);
const activeTab = ref('about');
const pendingConfig = ref({});
const frameHeight = ref(0);
const { locale } = useI18n();
const { version: appVersion } = useAppVersion();
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const projectId = computed(() => (OBJECT_ID.test(String(route.query.projectId || '')) ? String(route.query.projectId) : null));

const isApp = computed(() => plugin.value?.pluginType === 'app');
const firstPartyApp = computed(() => firstPartyAppOf(pluginId.value));
const hasSettings = computed(() => !!plugin.value?.settingsPanel);
const hasWebhook = computed(() => !!plugin.value?.webhookUrl);
const typedSettings = computed(() => settingsFieldsOf(plugin.value).length > 0);
const pluginConfig = computed(() => ({ ...plugin.value?.config, ...pendingConfig.value }));
const isPinned = computed(() => isPluginPinned(pluginId.value));
function togglePin() { togglePluginPin(pluginId.value); }

watch(() => plugin.value?.pluginType, (type) => {
    if (type === 'app') activeTab.value = 'app';
}, { immediate: true });
watch(pluginId, () => {
    pendingConfig.value = {};
    crashed.value = false;
    frameHeight.value = 0;
    activeTab.value = plugin.value?.pluginType === 'app' ? 'app' : 'about';
});

/* Returning false stops a plugin's error at this page instead of reaching the app-wide handler. */
onErrorCaptured(() => {
    crashed.value = true;
    return false;
});

function reloadApp() {
    crashed.value = false;
    appKey.value += 1;
}

async function deactivateCrashed() {
    if (!(await actions.deactivate(pluginId.value))) return;
    crashed.value = false;
    activeTab.value = 'about';
}

const retryLoad = () => store.dispatch('plugins/fetchPlugins');

function goBack() {
    router.push({ name: 'Marketplace', params: { cid: cid.value } });
}

function fetchData() {
    if (!store.getters['plugins/loaded']) store.dispatch('plugins/fetchPlugins');
}

const currentTheme = () => document.documentElement.getAttribute('data-theme') || 'light';

function bridgeContext() {
    return {
        companyId: cid.value,
        projectId: projectId.value,
        userId: store.getters['settings/companyUserDetail']?.userId || localStorage.getItem('userId') || null,
        locale: locale.value,
        theme: currentTheme(),
        pluginId: plugin.value.pluginId,
        permissions: [...(plugin.value.permissions || [])],
        appVersion: appVersion.value,
    };
}

function navigateFromApp(path) {
    const target = router.resolve(path);
    if (!target.matched.length || String(target.name || '').startsWith('404') || target.params.cid !== cid.value) return false;
    router.push(target.fullPath);
    return true;
}

const bridge = computed(() => (plugin.value?.appUrl ? createPluginBridge({
    plugin: plugin.value,
    target: () => appFrame.value?.contentWindow || null,
    context: bridgeContext,
    callApi: (method, args) => apiRequest('post', `/api/v2/plugins/${encodeURIComponent(plugin.value.pluginId)}/bridge`, { method, args }).then((res) => res.data.data),
    navigate: navigateFromApp,
    resize: (height) => { frameHeight.value = height; },
    onError: () => { crashed.value = true; },
    reportError: (error) => reportAppError(plugin.value.pluginId, error),
}) : null));

function onIframeLoad() {
    frameHeight.value = 0;
    bridge.value?.sendInit();
}

const handlePluginMessage = (event) => bridge.value?.handleMessage(event);
const sendContextChanged = () => bridge.value?.sendContextChanged();
watch([projectId, locale], sendContextChanged);
watch(() => store.getters['plugins/dataChange'], (change) => {
    if (change?.pluginId === plugin.value?.pluginId) bridge.value?.sendDataChanged(change.key);
});

function updateConfigField(key, value) {
    pendingConfig.value = { ...pendingConfig.value, [key]: value };
}

async function saveConfig() {
    if (await actions.saveConfig(pluginId.value, pluginConfig.value)) pendingConfig.value = {};
}

const saveTypedConfig = (config) => actions.saveConfig(pluginId.value, config);

const handleActivate = () => actions.activate(pluginId.value);
const handleDeactivate = () => actions.deactivate(pluginId.value);

async function confirmUninstall() {
    if (!(await actions.uninstall(pluginId.value))) return;
    confirming.value = null;
    router.push({ name: 'Marketplace', params: { cid: cid.value } });
}

let themeObserver;
onMounted(() => {
    fetchData();
    window.addEventListener('message', handlePluginMessage);
    themeObserver = new MutationObserver(sendContextChanged);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
});

onBeforeUnmount(() => {
    window.removeEventListener('message', handlePluginMessage);
    if (themeObserver) themeObserver.disconnect();
});
</script>

<style scoped>
.pp-wrap { display: flex; flex-direction: column; height: 100%; background: var(--surface); }
.pp-topbar { display: flex; align-items: center; gap: 12px; padding: 12px 24px; border-bottom: 1px solid var(--border); }
.pp-back { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: none; border-radius: 8px; background: var(--surface); cursor: pointer; }
.pp-back .ah-mask-icon { width: 16px; height: 16px; background: var(--ink-2); }
.pp-title { font-size: 18px; font-weight: 600; color: var(--ink); margin: 0; }
.pp-status-badge { font-size: 11px; font-weight: 500; padding: 2px 8px; border-radius: 10px; text-transform: capitalize; }
.pp-status-badge.active { background: var(--ok-bg); color: var(--ok); }
.pp-status-badge.inactive { background: var(--surface); color: var(--ink-2); }
.pp-status-badge.blocked { background: var(--danger-bg); color: var(--danger-ink); text-transform: none; }
.pp-topbar-actions { margin-left: auto; display: flex; gap: 8px; }


.pp-app-shell { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
.pp-iframe-wrap { flex: 1; position: relative; }
.pp-iframe-wrap--sized { flex: none; }
.pp-app-shell--scroll { overflow-y: auto; }
.pp-iframe { position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: none; background: var(--surface); }

.pp-app-placeholder { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 40px; }
.pp-app-placeholder :deep(.pi) { opacity: 0.6; }
.pp-app-placeholder-title { font-size: 20px; font-weight: 600; color: var(--ink); margin: 0; }
.pp-app-placeholder-desc { font-size: 14px; color: var(--ink-2); margin: 0; }
.pp-app-placeholder-hint { font-size: 13px; color: var(--ink-2); opacity: 0.6; margin: 0; }

.pp-body { flex: 1; overflow-y: auto; padding: 24px; max-width: 720px; }

.pp-hero { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 24px; }
.pp-hero :deep(.pi) { flex-shrink: 0; }
.pp-hero-info { flex: 1; }
.pp-name { font-size: 20px; font-weight: 600; color: var(--ink); margin: 0 0 4px; }
.pp-desc { font-size: 14px; color: var(--ink-2); line-height: 1.5; margin: 0 0 8px; }

.pp-type-badge { font-size: 11px; font-weight: 500; padding: 2px 10px; border-radius: 10px; }
.pp-type-badge.app { background: var(--brand-tint); color: var(--brand); }
.pp-type-badge.feature { background: var(--surface); color: var(--ink-2); }

.pp-card { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 16px; margin-bottom: 16px; }
.pp-card-title { font-size: 13px; font-weight: 600; color: var(--ink); margin: 0 0 12px; text-transform: uppercase; letter-spacing: 0.5px; }

.pp-meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pp-meta-item { display: flex; flex-direction: column; gap: 2px; }
.pp-meta-label { font-size: 11px; color: var(--ink-2); }
.pp-meta-value { font-size: 13px; color: var(--ink); font-weight: 500; display: flex; align-items: center; gap: 6px; }

.pp-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.pp-dot.active { background: var(--ok); }
.pp-dot.inactive { background: var(--ink-2); }

.pp-perms { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.pp-perms li { font-size: 12px; padding: 4px 10px; border-radius: 12px; background: var(--surface); color: var(--ink-2); border: 1px solid var(--border); }

.pp-widgets-list { display: flex; flex-direction: column; gap: 8px; }
.pp-widget-item { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink); padding: 8px 12px; background: var(--surface); border-radius: 8px; }
.pp-widget-item :deep(.pi) { flex-shrink: 0; }

.pp-settings { max-width: 600px; }
.pp-config-grid { display: flex; flex-direction: column; gap: 12px; }
.pp-config-row { display: flex; flex-direction: column; gap: 4px; }
.pp-config-label { font-size: 12px; font-weight: 500; color: var(--ink-2); text-transform: capitalize; }
.pp-config-input { font-size: 13px; }
.pp-config-empty { font-size: 13px; color: var(--ink-2); padding: 8px 0; }

.pp-hooks-list { display: flex; flex-wrap: wrap; gap: 6px; }
.pp-hook-badge { font-size: 12px; padding: 4px 10px; border-radius: 12px; background: var(--surface); color: var(--ink-2); border: 1px solid var(--border); font-family: var(--font-mono); }

.pp-actions-card { display: flex; gap: 8px; }
.mp-btn { padding: 6px 14px; font-size: 13px; font-weight: 500; border: none; border-radius: 6px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.mp-btn:hover { opacity: 0.9; }
.mp-btn--outline { background: none; border: 1px solid var(--border); color: var(--ink-2); }
.mp-btn--outline:hover { border-color: var(--ink); color: var(--ink); }
.mp-btn--outline.active { border-color: var(--brand); color: var(--brand); }
.mp-btn--danger:hover { border-color: var(--danger); color: var(--danger); }
.mp-btn--sm { padding: 4px 10px; font-size: 12px; }

@media (max-width: 767px) {
    .pp-meta-grid { grid-template-columns: 1fr; }
}
</style>
