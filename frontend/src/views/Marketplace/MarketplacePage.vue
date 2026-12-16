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

                <div v-if="loading" class="mp-loading">{{ $t('Marketplace.loading') }}</div>

                <div v-else-if="!filtered.length" class="mp-empty">{{ $t('Marketplace.empty') }}</div>

                <div v-else class="mp-grid">
                    <div v-for="plugin in filtered" :key="plugin.pluginId" class="mp-card" @click="openDetail(plugin)">
                        <div class="mp-card-header">
                            <PluginIcon :icon="plugin.icon || 'extension'" size="lg" colored />
                            <div class="mp-card-info">
                                <h3 class="mp-card-name">{{ plugin.name }}</h3>
                                <span class="mp-card-author">{{ plugin.author }}</span>
                            </div>
                            <span v-if="plugin.pluginType === 'app'" class="mp-badge app-type">{{ $t('Marketplace.type_app') }}</span>
                            <span v-if="isBundled(plugin.pluginId)" class="mp-badge bundled">{{ $t('Marketplace.bundled') }}</span>
                            <span v-else-if="isInstalled(plugin.pluginId)" class="mp-badge installed">{{ $t('Marketplace.installed') }}</span>
                            <span v-else class="mp-badge">v{{ plugin.latestVersion }}</span>
                        </div>
                        <p class="mp-card-desc">{{ plugin.description }}</p>
                        <div class="mp-card-footer">
                            <span class="mp-card-cat">{{ plugin.category }}</span>
                            <template v-if="canManage">
                                <button v-if="isInstalled(plugin.pluginId)" class="mp-btn mp-btn--outline" @click.stop="handleUninstall(plugin)">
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
    </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { apiRequest } from '@/services';
import { useStore } from 'vuex';
import { maskOf } from '@/utils/iconMask';
import PluginIcon from './PluginIcon.vue';
import { useCanManagePlugins } from './pluginAccess';
const route = useRoute();
const router = useRouter();
const store = useStore();
const canManage = useCanManagePlugins();
const cid = computed(() => route.params.cid);
const homeIcon = new URL('@/assets/images/svg/Home.svg', import.meta.url).href;

const search = ref('');
const activeCategory = ref('all');
const loading = ref(true);
const registryPlugins = ref([]);
const installedPlugins = ref([]);

const categories = [
    { key: 'all' },
    { key: 'productivity' },
    { key: 'reporting' },
    { key: 'integrations' },
    { key: 'communication' },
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

function isInstalled(pluginId) {
    return installedPlugins.value.some((p) => p.pluginId === pluginId);
}

function isBundled(pluginId) {
    const p = installedPlugins.value.find((p) => p.pluginId === pluginId);
    return p?.bundled;
}

async function fetchData() {
    loading.value = true;
    try {
        const [regRes, instRes] = await Promise.all([
            apiRequest('get', '/api/v2/registry/plugins'),
            apiRequest('get', '/api/v2/plugins'),
        ]);
        registryPlugins.value = regRes?.data?.data || [];
        installedPlugins.value = instRes?.data?.data || [];
    } catch {
        registryPlugins.value = [];
        installedPlugins.value = [];
    }
    loading.value = false;
}

async function handleInstall(plugin) {
    try {
        await apiRequest('post', '/api/v2/plugins/install', {
            manifest: {
                id: plugin.pluginId,
                name: plugin.name,
                version: plugin.latestVersion,
                description: plugin.description,
                author: plugin.author,
                icon: plugin.icon,
                category: plugin.category,
                pluginType: plugin.pluginType || 'feature',
                permissions: plugin.permissions,
                entryPoints: plugin.entryPoints,
                projectToggle: plugin.projectToggle,
                minAppVersion: plugin.minAppVersion,
                sidebar: plugin.sidebar || null,
                settingsPanel: plugin.settingsPanel || null,
                widgets: plugin.widgets || [],
                hooks: plugin.hooks || [],
                appUrl: plugin.appUrl || '',
            },
        });
        await fetchData();
        store.dispatch('plugins/fetchPlugins');
    } catch { /* toast handled by interceptor */ }
}

async function handleUninstall(plugin) {
    try {
        await apiRequest('post', `/api/v2/plugins/${plugin.pluginId}/uninstall`);
        await fetchData();
        store.dispatch('plugins/fetchPlugins');
    } catch { /* toast handled by interceptor */ }
}

function openDetail(plugin) {
    router.push({ name: 'PluginDetail', params: { cid: cid.value, pluginId: plugin.pluginId } });
}

onMounted(fetchData);
</script>

<style scoped>
.mp-wrap { display: flex; flex-direction: column; height: 100%; background: var(--surface); }
.mp-topbar { display: flex; align-items: center; gap: 12px; padding: 16px 24px; border-bottom: 1px solid var(--border); }
.mp-home { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; background: var(--surface-raised); }
.mp-home .ah-mask-icon { width: 18px; height: 18px; background: var(--ink-muted); }
.mp-heading { flex: 1; }
.mp-title { font-size: 20px; font-weight: 600; color: var(--ink); margin: 0; }
.mp-lead { font-size: 13px; color: var(--ink-muted); margin: 4px 0 0; }

.mp-body { display: flex; flex: 1; overflow: hidden; }

.mp-rail { width: 200px; min-width: 200px; padding: 16px 12px; border-right: 1px solid var(--border); overflow-y: auto; }
.mp-cat { display: block; width: 100%; padding: 8px 12px; border: none; border-radius: 6px; background: none; color: var(--ink-muted); font-size: 13px; text-align: left; cursor: pointer; }
.mp-cat:hover { background: var(--surface-raised); color: var(--ink); }
.mp-cat.active { background: var(--brand-faint); color: var(--brand); font-weight: 500; }

.mp-content { flex: 1; padding: 20px 24px; overflow-y: auto; }
.mp-toolbar { margin-bottom: 20px; }
.mp-search { max-width: 360px; }
.mp-notice { margin: -8px 0 16px; padding: 10px 14px; font-size: 13px; color: var(--ink-muted); background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; }

.mp-loading, .mp-empty { color: var(--ink-muted); font-size: 14px; padding: 40px 0; text-align: center; }

.mp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }

.mp-card { background: var(--surface-raised); border: 1px solid var(--border); border-radius: 10px; padding: 16px; cursor: pointer; transition: box-shadow 0.15s; }
.mp-card:hover { box-shadow: 0 2px 8px var(--shadow); }

.mp-card-header { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.mp-card-header :deep(.pi) { flex-shrink: 0; }
.mp-card-info { flex: 1; min-width: 0; }
.mp-card-name { font-size: 15px; font-weight: 600; color: var(--ink); margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mp-card-author { font-size: 12px; color: var(--ink-muted); }

.mp-badge { font-size: 11px; padding: 2px 8px; border-radius: 10px; background: var(--surface); color: var(--ink-muted); white-space: nowrap; }
.mp-badge.installed { background: var(--success-faint); color: var(--success); }
.mp-badge.bundled { background: var(--brand-faint); color: var(--brand); }
.mp-badge.app-type { background: var(--info-faint, var(--brand-faint)); color: var(--info, var(--brand)); }

.mp-card-desc { font-size: 13px; color: var(--ink-muted); line-height: 1.5; margin: 0 0 12px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

.mp-card-footer { display: flex; align-items: center; justify-content: space-between; }
.mp-card-cat { font-size: 11px; color: var(--ink-muted); text-transform: capitalize; }

.mp-btn { padding: 6px 14px; font-size: 13px; font-weight: 500; border: none; border-radius: 6px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.mp-btn:hover { opacity: 0.9; }
.mp-btn--outline { background: none; border: 1px solid var(--border); color: var(--ink-muted); }
.mp-btn--outline:hover { border-color: var(--danger); color: var(--danger); }

@media (max-width: 767px) {
    .mp-rail { display: none; }
    .mp-content { padding: 16px; }
    .mp-grid { grid-template-columns: 1fr; }
}
</style>
