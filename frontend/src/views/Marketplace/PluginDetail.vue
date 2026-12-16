<template>
    <div class="ah-page pd-wrap">
        <div class="pd-topbar">
            <button class="pd-back" @click="goBack" :title="$t('Marketplace.back')" :aria-label="$t('Marketplace.back')">
                <span class="ah-mask-icon" :style="maskOf(backIcon)" aria-hidden="true"></span>
            </button>
            <h1 class="pd-title">{{ plugin?.name || $t('Marketplace.loading') }}</h1>
        </div>

        <div v-if="loading" class="pd-loading">{{ $t('Marketplace.loading') }}</div>

        <div v-else-if="!plugin" class="pd-empty">{{ $t('Marketplace.plugin_not_found') }}</div>

        <div v-else class="pd-body">
            <div class="pd-main">
                <div class="pd-hero">
                    <PluginIcon :icon="plugin.icon || 'extension'" size="xl" colored />
                    <div class="pd-hero-info">
                        <h2 class="pd-name">{{ plugin.name }}</h2>
                        <span class="pd-author">{{ $t('Marketplace.by') }} {{ plugin.author }}</span>
                        <span class="pd-version">v{{ plugin.latestVersion || plugin.version }}</span>
                    </div>
                    <div v-if="canManage" class="pd-hero-actions">
                        <button v-if="installed" class="mp-btn mp-btn--outline" @click="handleUninstall">{{ $t('Marketplace.uninstall') }}</button>
                        <button v-else class="mp-btn" @click="handleInstall">{{ $t('Marketplace.install') }}</button>
                    </div>
                </div>

                <p v-if="!canManage" class="pd-notice" data-test="pd-admin-only">{{ $t('Marketplace.admin_only') }}</p>

                <p class="pd-desc">{{ plugin.description }}</p>

                <div v-if="plugin.permissions?.length" class="pd-section">
                    <h3>{{ $t('Marketplace.permissions') }}</h3>
                    <ul class="pd-perms">
                        <li v-for="perm in plugin.permissions" :key="perm">{{ perm }}</li>
                    </ul>
                </div>

                <div v-if="installed && installedData" class="pd-section">
                    <h3>{{ $t('Marketplace.status') }}</h3>
                    <div class="pd-status-row">
                        <span class="pd-status-dot" :class="installedData.status"></span>
                        <span>{{ installedData.status }}</span>
                        <template v-if="canManage">
                            <button v-if="installedData.status === 'active'" class="mp-btn mp-btn--outline mp-btn--sm" @click="handleDeactivate">{{ $t('Marketplace.deactivate') }}</button>
                            <button v-else class="mp-btn mp-btn--sm" @click="handleActivate">{{ $t('Marketplace.activate') }}</button>
                        </template>
                    </div>
                </div>
            </div>

            <aside class="pd-sidebar">
                <div class="pd-meta">
                    <div class="pd-meta-row">
                        <span class="pd-meta-label">{{ $t('Marketplace.category') }}</span>
                        <span class="pd-meta-value">{{ plugin.category }}</span>
                    </div>
                    <div class="pd-meta-row">
                        <span class="pd-meta-label">{{ $t('Marketplace.version') }}</span>
                        <span class="pd-meta-value">{{ plugin.latestVersion || plugin.version }}</span>
                    </div>
                    <div v-if="plugin.minAppVersion" class="pd-meta-row">
                        <span class="pd-meta-label">{{ $t('Marketplace.min_version') }}</span>
                        <span class="pd-meta-value">{{ plugin.minAppVersion }}</span>
                    </div>
                    <div class="pd-meta-row">
                        <span class="pd-meta-label">{{ $t('Marketplace.plugin_type') }}</span>
                        <span class="pd-meta-value">{{ (plugin.pluginType || 'feature') === 'app' ? $t('Marketplace.type_app') : $t('Marketplace.type_feature') }}</span>
                    </div>
                    <div v-if="plugin.projectToggle" class="pd-meta-row">
                        <span class="pd-meta-label">{{ $t('Marketplace.project_toggle') }}</span>
                        <span class="pd-meta-value">{{ $t('Marketplace.yes') }}</span>
                    </div>
                    <div v-if="plugin.hooks?.length" class="pd-meta-row">
                        <span class="pd-meta-label">{{ $t('Marketplace.event_hooks') }}</span>
                        <span class="pd-meta-value">{{ plugin.hooks.length }}</span>
                    </div>
                </div>
            </aside>
        </div>
    </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { apiRequest } from '@/services';
import { maskOf } from '@/utils/iconMask';
import PluginIcon from './PluginIcon.vue';
import { useCanManagePlugins } from './pluginAccess';
const route = useRoute();
const router = useRouter();
const store = useStore();
const canManage = useCanManagePlugins();
const cid = computed(() => route.params.cid);
const pluginId = computed(() => route.params.pluginId);
const backIcon = new URL('@/assets/images/svg/back_arrow.svg', import.meta.url).href;

const loading = ref(true);
const plugin = ref(null);
const installedData = ref(null);

const installed = computed(() => Boolean(installedData.value));

function goBack() {
    router.push({ name: 'Marketplace', params: { cid: cid.value } });
}

async function fetchData() {
    loading.value = true;
    try {
        const [regRes, instRes] = await Promise.all([
            apiRequest('get', `/api/v2/registry/plugins/${pluginId.value}`),
            apiRequest('get', `/api/v2/plugins/${pluginId.value}`).catch(() => null),
        ]);
        plugin.value = regRes?.data?.data || null;
        installedData.value = instRes?.data?.data || null;
    } catch {
        plugin.value = null;
    }
    loading.value = false;
}

async function handleInstall() {
    try {
        await apiRequest('post', '/api/v2/plugins/install', {
            manifest: {
                id: plugin.value.pluginId,
                name: plugin.value.name,
                version: plugin.value.latestVersion,
                description: plugin.value.description,
                author: plugin.value.author,
                icon: plugin.value.icon,
                category: plugin.value.category,
                pluginType: plugin.value.pluginType || 'feature',
                permissions: plugin.value.permissions,
                entryPoints: plugin.value.entryPoints,
                projectToggle: plugin.value.projectToggle,
                minAppVersion: plugin.value.minAppVersion,
                sidebar: plugin.value.sidebar || null,
                settingsPanel: plugin.value.settingsPanel || null,
                widgets: plugin.value.widgets || [],
                hooks: plugin.value.hooks || [],
                appUrl: plugin.value.appUrl || '',
            },
        });
        await fetchData();
        store.dispatch('plugins/fetchPlugins');
    } catch { /* toast */ }
}

async function handleUninstall() {
    try {
        await apiRequest('post', `/api/v2/plugins/${pluginId.value}/uninstall`);
        await fetchData();
        store.dispatch('plugins/fetchPlugins');
    } catch { /* toast */ }
}

async function handleActivate() {
    try {
        await apiRequest('post', `/api/v2/plugins/${pluginId.value}/activate`);
        await fetchData();
        store.dispatch('plugins/fetchPlugins');
    } catch { /* toast */ }
}

async function handleDeactivate() {
    try {
        await apiRequest('post', `/api/v2/plugins/${pluginId.value}/deactivate`);
        await fetchData();
        store.dispatch('plugins/fetchPlugins');
    } catch { /* toast */ }
}

onMounted(fetchData);
</script>

<style scoped>
.pd-wrap { display: flex; flex-direction: column; height: 100%; background: var(--surface); }
.pd-topbar { display: flex; align-items: center; gap: 12px; padding: 16px 24px; border-bottom: 1px solid var(--border); }
.pd-back { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: none; border-radius: 8px; background: var(--surface-raised); cursor: pointer; }
.pd-back .ah-mask-icon { width: 16px; height: 16px; background: var(--ink-muted); }
.pd-title { font-size: 18px; font-weight: 600; color: var(--ink); margin: 0; }

.pd-loading, .pd-empty { text-align: center; color: var(--ink-muted); padding: 60px 24px; }

.pd-body { display: flex; flex: 1; overflow-y: auto; padding: 24px; gap: 24px; }
.pd-main { flex: 1; min-width: 0; }

.pd-hero { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 24px; }
.pd-hero :deep(.pi) { flex-shrink: 0; }
.pd-hero-info { flex: 1; }
.pd-name { font-size: 22px; font-weight: 600; color: var(--ink); margin: 0; }
.pd-author { font-size: 13px; color: var(--ink-muted); margin-right: 12px; }
.pd-version { font-size: 12px; color: var(--ink-muted); background: var(--surface); padding: 2px 8px; border-radius: 10px; }

.pd-hero-actions { display: flex; gap: 8px; flex-shrink: 0; }

.pd-notice { margin: 0 0 20px; padding: 10px 14px; font-size: 13px; color: var(--ink-muted); background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; }
.pd-desc { font-size: 14px; color: var(--ink); line-height: 1.6; margin-bottom: 24px; }

.pd-section { margin-bottom: 24px; }
.pd-section h3 { font-size: 14px; font-weight: 600; color: var(--ink); margin: 0 0 8px; }
.pd-perms { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.pd-perms li { font-size: 12px; padding: 4px 10px; border-radius: 12px; background: var(--surface); color: var(--ink-muted); border: 1px solid var(--border); }

.pd-status-row { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--ink); }
.pd-status-dot { width: 8px; height: 8px; border-radius: 50%; }
.pd-status-dot.active { background: var(--success); }
.pd-status-dot.inactive { background: var(--ink-muted); }
.pd-status-dot.error { background: var(--danger); }

.pd-sidebar { width: 260px; min-width: 260px; }
.pd-meta { background: var(--surface-raised); border: 1px solid var(--border); border-radius: 10px; padding: 16px; }
.pd-meta-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--border); }
.pd-meta-row:last-child { border-bottom: none; }
.pd-meta-label { font-size: 12px; color: var(--ink-muted); }
.pd-meta-value { font-size: 12px; color: var(--ink); font-weight: 500; text-transform: capitalize; }

.mp-btn { padding: 6px 14px; font-size: 13px; font-weight: 500; border: none; border-radius: 6px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.mp-btn:hover { opacity: 0.9; }
.mp-btn--outline { background: none; border: 1px solid var(--border); color: var(--ink-muted); }
.mp-btn--outline:hover { border-color: var(--danger); color: var(--danger); }
.mp-btn--sm { padding: 4px 10px; font-size: 12px; }

@media (max-width: 767px) {
    .pd-body { flex-direction: column; }
    .pd-sidebar { width: 100%; min-width: 0; }
}
</style>
