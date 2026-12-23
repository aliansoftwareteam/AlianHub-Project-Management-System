<template>
    <div class="ah-page pd-wrap">
        <div class="pd-topbar">
            <button class="pd-back" @click="goBack" :title="$t('Marketplace.back')" :aria-label="$t('Marketplace.back')">
                <span class="ah-mask-icon" :style="maskOf(backIcon)" aria-hidden="true"></span>
            </button>
            <h1 class="pd-title">{{ plugin?.name || $t('Marketplace.loading') }}</h1>
        </div>

        <div v-if="loading" class="pd-body" aria-busy="true" data-test="pd-loading">
            <div class="pd-main"><CardSkeleton :rows="6" /></div>
            <aside class="pd-sidebar"><CardSkeleton :rows="4" /></aside>
        </div>

        <EmptyState
            v-else-if="loadFailed"
            data-test="pd-load-failed"
            :title="$t('Marketplace.load_failed_title')"
            :message="$t('Marketplace.load_failed_body')"
            :action-label="$t('Marketplace.retry')"
            @action="fetchData"
        />

        <EmptyState
            v-else-if="!plugin"
            illustration="search"
            :title="$t('Marketplace.plugin_not_found')"
            :action-label="$t('Marketplace.back')"
            @action="goBack"
        />

        <div v-else class="pd-body">
            <div class="pd-main">
                <div class="pd-hero">
                    <PluginIcon :icon="plugin.icon || 'extension'" size="xl" colored />
                    <div class="pd-hero-info">
                        <h2 class="pd-name">{{ plugin.name }}</h2>
                        <span class="pd-author">{{ $t('Marketplace.by') }} {{ plugin.author }}</span>
                        <span class="pd-version" data-test="pd-version">v{{ installedData?.version || plugin.latestVersion || plugin.version }}</span>
                    </div>
                    <div v-if="canManage" class="pd-hero-actions">
                        <button v-if="update?.compatible" class="mp-btn" data-test="pd-update" @click="updating = true">{{ $t('Marketplace.update_to', { version: update.latestVersion }) }}</button>
                        <button v-if="installed" class="mp-btn mp-btn--outline" @click="confirming = plugin">{{ $t('Marketplace.uninstall') }}</button>
                        <button v-else class="mp-btn" @click="handleInstall">{{ $t('Marketplace.install') }}</button>
                    </div>
                </div>

                <p v-if="!canManage" class="pd-notice" data-test="pd-admin-only">{{ $t('Marketplace.admin_only') }}</p>

                <PluginScreenshots v-if="plugin.screenshots?.length" :shots="plugin.screenshots" :name="plugin.name" />

                <p class="pd-desc">{{ plugin.description }}</p>

                <div v-if="update" class="pd-section pd-update" data-test="pd-update-section">
                    <h3>{{ $t('Marketplace.update_whats_new', { version: update.latestVersion }) }}</h3>
                    <PluginChangelog v-if="update.changelog?.length" :entries="update.changelog" />
                    <p v-if="!update.compatible" class="pd-notice">{{ $t('Marketplace.update_needs_app', { version: update.minAppVersion }) }}</p>
                </div>

                <div v-if="history.length" class="pd-section" data-test="pd-whats-new">
                    <h3>{{ $t('Marketplace.whats_new') }}</h3>
                    <PluginChangelog :entries="shownHistory" />
                    <button v-if="history.length > HISTORY_PREVIEW" type="button" class="pd-more" data-test="pd-whats-new-toggle" @click="showAllHistory = !showAllHistory">
                        {{ showAllHistory ? $t('Marketplace.show_fewer') : $t('Marketplace.show_all_changes', { n: history.length }) }}
                    </button>
                </div>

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
                        <span>{{ $t('Marketplace.status_' + installedData.status) }}</span>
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
                        <span class="pd-meta-value">{{ $t('Marketplace.cat_' + (plugin.category || 'other')) }}</span>
                    </div>
                    <div v-if="installedData" class="pd-meta-row">
                        <span class="pd-meta-label">{{ $t('Marketplace.installed_version') }}</span>
                        <span class="pd-meta-value">{{ installedData.version }}</span>
                    </div>
                    <div class="pd-meta-row">
                        <span class="pd-meta-label">{{ installedData ? $t('Marketplace.latest_version') : $t('Marketplace.version') }}</span>
                        <span class="pd-meta-value">{{ plugin.latestVersion || plugin.version }}</span>
                    </div>
                    <div class="pd-meta-row">
                        <span class="pd-meta-label">{{ $t('Marketplace.installs') }}</span>
                        <span class="pd-meta-value" data-test="pd-install-count">{{ plugin.installCount || 0 }}</span>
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
                <div v-if="plugin.tags?.length" class="pd-tags" data-test="pd-tags">
                    <span class="pd-meta-label">{{ $t('Marketplace.tags') }}</span>
                    <ul class="pd-perms">
                        <li v-for="tag in plugin.tags" :key="tag">
                            <router-link :to="{ name: 'Marketplace', params: { cid }, query: { q: tag } }" class="pd-tag">{{ tag }}</router-link>
                        </li>
                    </ul>
                </div>
            </aside>
        </div>
        <UpdateConfirm v-if="updating && update" :plugin="plugin" :update="update" :busy="busy === 'update'" @confirm="confirmUpdate" @cancel="updating = false" />
        <UninstallConfirm v-if="confirming" :plugin="confirming" :busy="busy === 'uninstall'" @confirm="confirmUninstall" @cancel="confirming = null" />
    </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { apiRequest } from '@/services';
import { maskOf } from '@/utils/iconMask';
import PluginIcon from './PluginIcon.vue';
import CardSkeleton from '@/components/atom/CardSkeleton/CardSkeleton.vue';
import EmptyState from '@/components/atom/EmptyState/EmptyState.vue';
import { useCanManagePlugins } from './pluginAccess';
import { usePluginActions } from './pluginActions';
import UninstallConfirm from './UninstallConfirm.vue';
import UpdateConfirm from './UpdateConfirm.vue';
import PluginChangelog from './PluginChangelog.vue';
import PluginScreenshots from './PluginScreenshots.vue';

const HISTORY_PREVIEW = 5;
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

const loading = ref(true);
const registryFailed = ref(false);
const loadFailed = computed(() => registryFailed.value || store.getters['plugins/loadFailed']);
const plugin = ref(null);
const installedData = computed(() => store.getters['plugins/pluginById'](pluginId.value));
const installed = computed(() => Boolean(installedData.value));
const update = computed(() => installedData.value?.update || null);
const updating = ref(false);
const showAllHistory = ref(false);
const history = computed(() => plugin.value?.changelog || []);
const shownHistory = computed(() => (showAllHistory.value ? history.value : history.value.slice(0, HISTORY_PREVIEW)));

/* Going back to the Marketplace page the user came from keeps its search, sort and category. */
function goBack() {
    const previous = window.history.state?.back;
    if (typeof previous === 'string' && previous.startsWith(`/${cid.value}/marketplace`)) router.back();
    else router.push({ name: 'Marketplace', params: { cid: cid.value } });
}

async function fetchData() {
    loading.value = true;
    registryFailed.value = false;
    try {
        const [regRes] = await Promise.all([
            apiRequest('get', `/api/v2/registry/plugins/${pluginId.value}`),
            store.getters['plugins/loaded'] && !store.getters['plugins/loadFailed'] ? null : store.dispatch('plugins/fetchPlugins'),
        ]);
        plugin.value = regRes?.data?.data || null;
    } catch (error) {
        plugin.value = null;
        registryFailed.value = error?.response?.status !== 404;
    }
    loading.value = false;
}

const handleInstall = () => actions.install(plugin.value);
async function confirmUninstall() {
    if (await actions.uninstall(pluginId.value)) confirming.value = null;
}
async function confirmUpdate() {
    await actions.update(pluginId.value, update.value.addedPermissions);
    updating.value = false;
}
const handleActivate = () => actions.activate(pluginId.value);
const handleDeactivate = () => actions.deactivate(pluginId.value);

watch(installed, async () => {
    if (loading.value || !plugin.value) return;
    const res = await apiRequest('get', `/api/v2/registry/plugins/${pluginId.value}`).catch(() => null);
    if (res?.data?.data) plugin.value = res.data.data;
});

onMounted(fetchData);
</script>

<style scoped>
.pd-wrap { display: flex; flex-direction: column; height: 100%; background: var(--surface); }
.pd-topbar { display: flex; align-items: center; gap: 12px; padding: 16px 24px; border-bottom: 1px solid var(--border); }
.pd-back { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: none; border-radius: 8px; background: var(--surface); cursor: pointer; }
.pd-back .ah-mask-icon { width: 16px; height: 16px; background: var(--ink-2); }
.pd-title { font-size: 18px; font-weight: 600; color: var(--ink); margin: 0; }


.pd-body { display: flex; flex: 1; overflow-y: auto; padding: 24px; gap: 24px; }
.pd-main { flex: 1; min-width: 0; }

.pd-hero { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 24px; }
.pd-hero :deep(.pi) { flex-shrink: 0; }
.pd-hero-info { flex: 1; }
.pd-name { font-size: 22px; font-weight: 600; color: var(--ink); margin: 0; }
.pd-author { font-size: 13px; color: var(--ink-2); margin-right: 12px; }
.pd-version { font-size: 12px; color: var(--ink-2); background: var(--surface); padding: 2px 8px; border-radius: 10px; }

.pd-hero-actions { display: flex; gap: 8px; flex-shrink: 0; }

.pd-notice { margin: 0 0 20px; padding: 10px 14px; font-size: 13px; color: var(--ink-2); background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }
.pd-desc { font-size: 14px; color: var(--ink); line-height: 1.6; margin-bottom: 24px; }

.pd-section { margin-bottom: 24px; }
.pd-section h3 { font-size: 14px; font-weight: 600; color: var(--ink); margin: 0 0 8px; }
.pd-update { padding: 12px 14px; border: 1px solid var(--border); border-radius: 8px; }
.pd-update .pd-notice { margin: 8px 0 0; }
.pd-perms { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.pd-perms li { font-size: 12px; padding: 4px 10px; border-radius: 12px; background: var(--surface); color: var(--ink-2); border: 1px solid var(--border); }
.pd-more { margin-top: 10px; padding: 0; border: none; background: none; color: var(--brand); font-size: 12.5px; cursor: pointer; }
.pd-more:hover { text-decoration: underline; }
.pd-tags { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.pd-tags li { padding: 0; }
.pd-tag { display: block; padding: 4px 10px; color: var(--ink-2); text-decoration: none; }
.pd-tag:hover { color: var(--brand); }

.pd-status-row { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--ink); }
.pd-status-dot { width: 8px; height: 8px; border-radius: 50%; }
.pd-status-dot.active { background: var(--ok); }
.pd-status-dot.inactive { background: var(--ink-2); }
.pd-status-dot.error { background: var(--danger); }

.pd-sidebar { width: 260px; min-width: 260px; }
.pd-meta { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 16px; }
.pd-meta-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--border); }
.pd-meta-row:last-child { border-bottom: none; }
.pd-meta-label { font-size: 12px; color: var(--ink-2); }
.pd-meta-value { font-size: 12px; color: var(--ink); font-weight: 500; text-transform: capitalize; }

.mp-btn { padding: 6px 14px; font-size: 13px; font-weight: 500; border: none; border-radius: 6px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.mp-btn:hover { opacity: 0.9; }
.mp-btn--outline { background: none; border: 1px solid var(--border); color: var(--ink-2); }
.mp-btn--outline:hover { border-color: var(--danger); color: var(--danger); }
.mp-btn--sm { padding: 4px 10px; font-size: 12px; }

@media (max-width: 767px) {
    .pd-body { flex-direction: column; }
    .pd-sidebar { width: 100%; min-width: 0; }
}
</style>
