<template>
    <div class="ah-page mp-wrap">
        <div class="mp-topbar">
            <router-link :to="{ name: 'Home', params: { cid } }" class="mp-home" :title="$t('Marketplace.home')" :aria-label="$t('Marketplace.home')">
                <span class="ah-mask-icon" :style="maskOf(homeIcon)" aria-hidden="true"></span>
            </router-link>
            <div class="mp-heading">
                <h1 class="mp-title">{{ $t('Marketplace.title') }}</h1>
                <p class="mp-lead">{{ $t('Marketplace.lead') }}</p>
            </div>
        </div>

        <div class="mp-body">
            <aside class="mp-rail">
                <button v-for="c in categories" :key="c.key" class="mp-cat" :class="{ active: activeCategory === c.key }" @click="activeCategory = c.key">
                    <span class="mp-cat-name">{{ $t('Marketplace.cat_' + c.key) }}</span>
                </button>
            </aside>

            <section class="mp-content">
                <div class="mp-toolbar">
                    <input v-model="search" class="ah-input mp-search" :placeholder="$t('Marketplace.search_placeholder')" />
                </div>

                <p v-if="!canManage" class="mp-notice" data-test="mp-admin-only">{{ $t('Marketplace.admin_only') }}</p>

                <div v-if="loading" class="mp-grid" aria-busy="true" data-test="mp-loading">
                    <div v-for="n in 6" :key="n" class="mp-card mp-card--skeleton"><CardSkeleton :rows="3" /></div>
                </div>

                <EmptyState
                    v-else-if="loadFailed"
                    data-test="mp-load-failed"
                    :title="$t('Marketplace.load_failed_title')"
                    :message="$t('Marketplace.load_failed_body')"
                    :action-label="$t('Marketplace.retry')"
                    @action="fetchData"
                />

                <EmptyState
                    v-else-if="!filtered.length"
                    data-test="mp-empty"
                    :illustration="isFiltered ? 'search' : 'generic'"
                    :title="isFiltered ? $t('Marketplace.empty_filtered_title') : $t('Marketplace.empty_catalog_title')"
                    :message="isFiltered ? $t('Marketplace.empty_filtered_body') : $t('Marketplace.empty_catalog_body')"
                    :secondary-label="isFiltered ? $t('Marketplace.clear_filters') : ''"
                    @secondary="clearFilters"
                />

                <div v-else class="mp-grid">
                    <div v-for="plugin in filtered" :key="plugin.pluginId" class="mp-card" @click="openDetail(plugin)">
                        <div class="mp-card-header">
                            <PluginIcon :icon="plugin.icon || 'extension'" size="lg" colored />
                            <div class="mp-card-info">
                                <h3 class="mp-card-name">{{ plugin.name }}</h3>
                                <span class="mp-card-author">{{ plugin.author }}</span>
                            </div>
                            <span v-if="plugin.pluginType === 'app'" class="mp-badge app-type">{{ $t('Marketplace.type_app') }}</span>
                            <span v-if="canManage && updateOf(plugin.pluginId)" class="mp-badge update" data-test="mp-update-badge">{{ $t('Marketplace.update_available') }}</span>
                            <span v-else-if="isBundled(plugin.pluginId)" class="mp-badge bundled">{{ $t('Marketplace.bundled') }}</span>
                            <span v-else-if="isInstalled(plugin.pluginId)" class="mp-badge installed">{{ $t('Marketplace.installed') }}</span>
                            <span v-else class="mp-badge">v{{ plugin.latestVersion }}</span>
                        </div>
                        <p class="mp-card-desc">{{ plugin.description }}</p>
                        <div class="mp-card-footer">
                            <span class="mp-card-cat">{{ $t('Marketplace.cat_' + (plugin.category || 'other')) }}</span>
                            <span class="mp-card-installs" data-test="mp-install-count">{{ $t('Marketplace.install_count', { n: plugin.installCount || 0 }, plugin.installCount || 0) }}</span>
                            <template v-if="canManage">
                                <button v-if="isInstalled(plugin.pluginId)" class="mp-btn mp-btn--outline" @click.stop="confirming = plugin">
                                    {{ $t('Marketplace.uninstall') }}
                                </button>
                                <button v-else class="mp-btn" @click.stop="handleInstall(plugin)">
                                    {{ $t('Marketplace.install') }}
                                </button>
                            </template>
                        </div>
                    </div>
                </div>
            </section>
        </div>
        <UninstallConfirm v-if="confirming" :plugin="confirming" :busy="busy === 'uninstall'" @confirm="confirmUninstall" @cancel="confirming = null" />
    </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { apiRequest } from '@/services';
import { useStore } from 'vuex';
import { maskOf } from '@/utils/iconMask';
import PluginIcon from './PluginIcon.vue';
import CardSkeleton from '@/components/atom/CardSkeleton/CardSkeleton.vue';
import EmptyState from '@/components/atom/EmptyState/EmptyState.vue';
import { useCanManagePlugins } from './pluginAccess';
import { usePluginActions } from './pluginActions';
import UninstallConfirm from './UninstallConfirm.vue';
const route = useRoute();
const router = useRouter();
const store = useStore();
const canManage = useCanManagePlugins();
const actions = usePluginActions();
const { busy } = actions;
const confirming = ref(null);
const cid = computed(() => route.params.cid);
const homeIcon = new URL('@/assets/images/svg/Home.svg', import.meta.url).href;

const search = ref('');
const activeCategory = ref('all');
const loading = ref(true);
const registryFailed = ref(false);
const loadFailed = computed(() => registryFailed.value || store.getters['plugins/loadFailed']);
const isFiltered = computed(() => Boolean(search.value) || activeCategory.value !== 'all');
const registryPlugins = ref([]);
const installedPlugins = computed(() => store.getters['plugins/allPlugins']);

const categories = [
    { key: 'all' },
    { key: 'productivity' },
    { key: 'reporting' },
    { key: 'integrations' },
    { key: 'communication' },
    { key: 'design' },
    { key: 'development' },
    { key: 'analytics' },
    { key: 'automation' },
    { key: 'tools' },
    { key: 'other' },
];

const filtered = computed(() => {
    let list = registryPlugins.value;
    if (activeCategory.value !== 'all') {
        list = list.filter((p) => p.category === activeCategory.value);
    }
    if (search.value) {
        const q = search.value.toLowerCase();
        list = list.filter((p) =>
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q)
        );
    }
    return list;
});

const updateOf = (pluginId) => store.getters['plugins/updateFor'](pluginId)?.compatible;

function isInstalled(pluginId) {
    return installedPlugins.value.some((p) => p.pluginId === pluginId);
}

function isBundled(pluginId) {
    return installedPlugins.value.find((p) => p.pluginId === pluginId)?.bundled;
}

function clearFilters() {
    search.value = '';
    activeCategory.value = 'all';
}

async function refreshCounts() {
    const res = await apiRequest('get', '/api/v2/registry/plugins').catch(() => null);
    if (res?.data?.data) registryPlugins.value = res.data.data;
}

async function fetchData() {
    loading.value = true;
    registryFailed.value = false;
    try {
        const [regRes] = await Promise.all([
            apiRequest('get', '/api/v2/registry/plugins'),
            store.getters['plugins/loaded'] && !store.getters['plugins/loadFailed'] ? null : store.dispatch('plugins/fetchPlugins'),
        ]);
        registryPlugins.value = regRes?.data?.data || [];
    } catch {
        registryPlugins.value = [];
        registryFailed.value = true;
    }
    loading.value = false;
}

const handleInstall = (plugin) => actions.install(plugin);
async function confirmUninstall() {
    if (await actions.uninstall(confirming.value.pluginId)) confirming.value = null;
}

function openDetail(plugin) {
    router.push({ name: 'PluginDetail', params: { cid: cid.value, pluginId: plugin.pluginId } });
}

watch(() => installedPlugins.value.map((p) => p.pluginId).join(), () => { if (!loading.value) refreshCounts(); });

onMounted(fetchData);
</script>

<style scoped>
.mp-wrap { display: flex; flex-direction: column; height: 100%; background: var(--surface); }
.mp-topbar { display: flex; align-items: center; gap: 12px; padding: 16px 24px; border-bottom: 1px solid var(--border); }
.mp-home { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; background: var(--surface); }
.mp-home .ah-mask-icon { width: 18px; height: 18px; background: var(--ink-2); }
.mp-heading { flex: 1; }
.mp-title { font-size: 20px; font-weight: 600; color: var(--ink); margin: 0; }
.mp-lead { font-size: 13px; color: var(--ink-2); margin: 4px 0 0; }

.mp-body { display: flex; flex: 1; overflow: hidden; }

.mp-rail { width: 200px; min-width: 200px; padding: 16px 12px; border-right: 1px solid var(--border); overflow-y: auto; }
.mp-cat { display: block; width: 100%; padding: 8px 12px; border: none; border-radius: 6px; background: none; color: var(--ink-2); font-size: 13px; text-align: left; cursor: pointer; }
.mp-cat:hover { background: var(--surface-hover); color: var(--ink); }
.mp-cat.active { background: var(--brand-tint); color: var(--brand); font-weight: 500; }

.mp-content { flex: 1; padding: 20px 24px; overflow-y: auto; }
.mp-toolbar { margin-bottom: 20px; }
.mp-search { max-width: 360px; }
.mp-notice { margin: -8px 0 16px; padding: 10px 14px; font-size: 13px; color: var(--ink-2); background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }

.mp-card--skeleton { padding: 8px; cursor: default; }
.mp-card--skeleton:hover { box-shadow: none; }

.mp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }

.mp-card { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 16px; cursor: pointer; transition: box-shadow 0.15s; }
.mp-card:hover { box-shadow: 0 2px 8px var(--shadow-ink); }

.mp-card-header { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.mp-card-header :deep(.pi) { flex-shrink: 0; }
.mp-card-info { flex: 1; min-width: 0; }
.mp-card-name { font-size: 15px; font-weight: 600; color: var(--ink); margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mp-card-author { font-size: 12px; color: var(--ink-2); }

.mp-badge { font-size: 11px; padding: 2px 8px; border-radius: 10px; background: var(--surface); color: var(--ink-2); white-space: nowrap; }
.mp-badge.installed { background: var(--ok-bg); color: var(--ok); }
.mp-badge.bundled { background: var(--brand-tint); color: var(--brand); }
.mp-badge.update { background: var(--warn-bg); color: var(--warn); }
.mp-badge.app-type { background: var(--brand-tint); color: var(--brand); }

.mp-card-desc { font-size: 13px; color: var(--ink-2); line-height: 1.5; margin: 0 0 12px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

.mp-card-footer { display: flex; align-items: center; justify-content: space-between; }
.mp-card-cat { font-size: 11px; color: var(--ink-2); text-transform: capitalize; }
.mp-card-installs { margin-left: auto; margin-right: 10px; font-size: 11px; color: var(--ink-2); }

.mp-btn { padding: 6px 14px; font-size: 13px; font-weight: 500; border: none; border-radius: 6px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.mp-btn:hover { opacity: 0.9; }
.mp-btn--outline { background: none; border: 1px solid var(--border); color: var(--ink-2); }
.mp-btn--outline:hover { border-color: var(--danger); color: var(--danger); }

@media (max-width: 767px) {
    .mp-rail { display: none; }
    .mp-content { padding: 16px; }
    .mp-grid { grid-template-columns: 1fr; }
}
</style>
