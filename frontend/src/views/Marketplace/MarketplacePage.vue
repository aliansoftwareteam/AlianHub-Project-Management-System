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
            <a v-if="developerUrl" :href="developerUrl" target="_blank" rel="noopener noreferrer" class="ah-btn ah-btn--outline ah-btn--sm" data-test="mp-build">{{ $t('Marketplace.build_app') }}</a>
        </div>

        <div class="mp-body">
            <nav class="mp-rail" :aria-label="$t('Marketplace.categories_label')" data-test="mp-rail">
                <router-link :to="categoryRoute('')" class="mp-cat" :class="{ active: !category }" data-test="mp-cat-all">
                    <ShellIcon name="layers" :size="16" class="mp-cat-icon" />
                    <span class="mp-cat-name">{{ $t('Marketplace.all_apps') }}</span>
                    <span class="mp-cat-count">{{ registryPlugins.length }}</span>
                </router-link>
                <router-link
                    v-for="c in railCategories"
                    :key="c.key"
                    :to="categoryRoute(c.key)"
                    class="mp-cat"
                    :class="{ active: category === c.key }"
                    :data-test="'mp-cat-' + c.key"
                >
                    <ShellIcon :name="c.icon" :size="16" class="mp-cat-icon" />
                    <span class="mp-cat-name">{{ $t('Marketplace.cat_' + c.key) }}</span>
                    <span class="mp-cat-count">{{ counts[c.key] }}</span>
                </router-link>
            </nav>

            <section class="mp-content">
                <header v-if="category" class="mp-cat-header" data-test="mp-cat-header">
                    <h2 class="mp-cat-title">{{ $t('Marketplace.cat_' + category) }}</h2>
                    <p class="mp-cat-desc">{{ $t('Marketplace.cat_' + category + '_desc') }}</p>
                </header>

                <div class="mp-toolbar">
                    <input v-model="search" type="search" class="ah-input mp-search" :placeholder="$t('Marketplace.search_placeholder')" :aria-label="$t('Marketplace.search_placeholder')" />
                    <select class="ah-input mp-select mp-cat-menu" :value="category" :aria-label="$t('Marketplace.category_menu')" data-test="mp-cat-menu" @change="goToCategory($event.target.value)">
                        <option value="">{{ $t('Marketplace.all_apps') }}</option>
                        <option v-for="c in railCategories" :key="c.key" :value="c.key">{{ $t('Marketplace.cat_' + c.key) }} ({{ counts[c.key] }})</option>
                    </select>
                    <label class="mp-sort">
                        <span class="mp-sort-label">{{ $t('Marketplace.sort_label') }}</span>
                        <select v-model="sort" class="ah-input mp-select" data-test="mp-sort">
                            <option v-for="key in SORTS" :key="key" :value="key">{{ $t('Marketplace.sort_' + key) }}</option>
                        </select>
                    </label>
                </div>

                <p v-if="!canManage" class="mp-notice" data-test="mp-admin-only">{{ $t('Marketplace.admin_only') }}</p>

                <div v-if="loading" class="mp-grid" aria-busy="true" data-test="mp-loading">
                    <div v-for="n in 6" :key="n" class="mp-skeleton"><CardSkeleton :rows="3" /></div>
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

                <template v-else>
                    <section v-for="section in sections" :key="section.key" class="mp-section" :data-test="'mp-section-' + section.key">
                        <h2 class="mp-section-title">{{ $t('Marketplace.section_' + section.key) }}</h2>
                        <div class="mp-grid">
                            <MarketplaceCard v-for="plugin in section.plugins" :key="plugin.pluginId" v-bind="cardProps(plugin)" @open="openDetail" @install="handleInstall" @uninstall="confirming = $event" />
                        </div>
                    </section>
                    <section class="mp-section" data-test="mp-section-all">
                        <h2 v-if="sections.length" class="mp-section-title">{{ $t('Marketplace.all_apps') }}</h2>
                        <div class="mp-grid">
                            <MarketplaceCard v-for="plugin in filtered" :key="plugin.pluginId" v-bind="cardProps(plugin)" @open="openDetail" @install="handleInstall" @uninstall="confirming = $event" />
                        </div>
                    </section>
                </template>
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
import { PLUGIN_CATEGORIES, CATEGORY_KEYS, SORTS, queryCatalog, categoryCounts, isNew, releasedAt } from '@pluginCatalog';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import CardSkeleton from '@/components/atom/CardSkeleton/CardSkeleton.vue';
import EmptyState from '@/components/atom/EmptyState/EmptyState.vue';
import MarketplaceCard from './MarketplaceCard.vue';
import { useCanManagePlugins } from './pluginAccess';
import { usePluginActions } from './pluginActions';
import UninstallConfirm from './UninstallConfirm.vue';

const SECTION_SIZE = 6;

const route = useRoute();
const router = useRouter();
const store = useStore();
const canManage = useCanManagePlugins();
const actions = usePluginActions();
const { busy } = actions;
const confirming = ref(null);
const cid = computed(() => route.params.cid);
const homeIcon = new URL('@/assets/images/svg/Home.svg', import.meta.url).href;

const queryText = (value) => (typeof value === 'string' ? value : '');
const search = ref(queryText(route.query.q));
const sort = ref(SORTS.includes(route.query.sort) ? route.query.sort : 'relevance');
const category = computed(() => (CATEGORY_KEYS.includes(route.params.category) ? route.params.category : ''));

const loading = ref(true);
const registryFailed = ref(false);
const loadFailed = computed(() => registryFailed.value || store.getters['plugins/loadFailed']);
const isFiltered = computed(() => Boolean(search.value.trim()) || Boolean(category.value));
const registryPlugins = ref([]);
const developerUrl = ref('');
const installedPlugins = computed(() => store.getters['plugins/allPlugins']);

const counts = computed(() => categoryCounts(registryPlugins.value));
const railCategories = computed(() => PLUGIN_CATEGORIES.filter((c) => counts.value[c.key] > 0 || c.key === category.value));

const filtered = computed(() => queryCatalog(registryPlugins.value, { search: search.value, category: category.value, sort: sort.value }));

/* A row that would repeat the whole catalogue adds nothing, so it only shows when it is a subset. */
const sections = computed(() => {
    if (isFiltered.value) return [];
    const all = registryPlugins.value;
    const featured = queryCatalog(all, { featured: true });
    const fresh = all.filter((p) => isNew(p)).sort((a, b) => releasedAt(b) - releasedAt(a));
    return [
        { key: 'featured', plugins: featured },
        { key: 'new', plugins: fresh },
    ]
        .filter((s) => s.plugins.length && s.plugins.length < all.length)
        .map((s) => ({ ...s, plugins: s.plugins.slice(0, SECTION_SIZE) }));
});

const updateOf = (pluginId) => store.getters['plugins/updateFor'](pluginId)?.compatible;
const installedOf = (pluginId) => installedPlugins.value.find((p) => p.pluginId === pluginId);

function cardProps(plugin) {
    const installed = installedOf(plugin.pluginId);
    return {
        plugin,
        canManage: canManage.value,
        installed: Boolean(installed),
        bundled: Boolean(installed?.bundled),
        hasUpdate: Boolean(updateOf(plugin.pluginId)),
        fresh: isNew(plugin),
    };
}

function listQuery() {
    const query = {};
    if (search.value.trim()) query.q = search.value;
    if (sort.value !== 'relevance') query.sort = sort.value;
    return query;
}

function categoryRoute(key) {
    return key
        ? { name: 'MarketplaceCategory', params: { cid: cid.value, category: key }, query: listQuery() }
        : { name: 'Marketplace', params: { cid: cid.value }, query: listQuery() };
}

const goToCategory = (key) => router.push(categoryRoute(key));

function clearFilters() {
    search.value = '';
    if (category.value) goToCategory('');
}

watch([search, sort], () => router.replace({ query: listQuery() }));
watch(() => route.query.q, (q) => { if (queryText(q) !== search.value) search.value = queryText(q); });
watch(() => route.params.category, (key) => {
    if (route.name === 'MarketplaceCategory' && !CATEGORY_KEYS.includes(key)) router.replace(categoryRoute(''));
}, { immediate: true });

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

/* Empty when this server's owner turned the store off; the rest of the page does not wait for it. */
async function fetchStore() {
    const res = await apiRequest('get', '/api/v2/registry/store').catch(() => null);
    const url = res?.data?.data?.developerUrl;
    developerUrl.value = /^https?:\/\//.test(url || '') ? url : '';
}

const handleInstall = (plugin) => actions.install(plugin);
async function confirmUninstall() {
    if (await actions.uninstall(confirming.value.pluginId)) confirming.value = null;
}

function openDetail(plugin) {
    router.push({ name: 'PluginDetail', params: { cid: cid.value, pluginId: plugin.pluginId } });
}

watch(() => installedPlugins.value.map((p) => p.pluginId).join(), () => { if (!loading.value) refreshCounts(); });

onMounted(() => {
    fetchData();
    fetchStore();
});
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

.mp-rail { width: 220px; min-width: 220px; padding: 16px 12px; border-right: 1px solid var(--border); overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
.mp-cat { display: flex; align-items: center; gap: 10px; box-sizing: border-box; width: 100%; padding: 8px 12px; border-radius: 6px; color: var(--ink-2); font-size: 13px; text-decoration: none; }
.mp-cat:hover { background: var(--surface-hover); color: var(--ink); }
.mp-cat.active { background: var(--brand-tint); color: var(--brand); font-weight: 500; }
.mp-cat-icon { flex-shrink: 0; }
.mp-cat-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mp-cat-count { font-size: 11px; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.mp-cat.active .mp-cat-count { color: var(--brand); }

.mp-content { flex: 1; padding: 20px 24px; overflow-y: auto; }
.mp-cat-header { margin-bottom: 16px; }
.mp-cat-title { font-size: 17px; font-weight: 600; color: var(--ink); margin: 0; }
.mp-cat-desc { font-size: 13px; color: var(--ink-2); margin: 4px 0 0; }

.mp-toolbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 20px; }
.mp-search { flex: 1; max-width: 360px; min-width: 180px; }
.mp-select { width: auto; padding-right: var(--sp-7, 28px); }
.mp-cat-menu { display: none; }
.mp-sort { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.mp-sort-label { font-size: 12px; color: var(--ink-2); white-space: nowrap; }
.mp-notice { margin: -8px 0 16px; padding: 10px 14px; font-size: 13px; color: var(--ink-2); background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }

.mp-section + .mp-section { margin-top: 28px; }
.mp-section-title { font-size: 14px; font-weight: 600; color: var(--ink); margin: 0 0 12px; }

.mp-skeleton { padding: 8px; border: 1px solid var(--border); border-radius: 10px; }

.mp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }

@media (max-width: 767px) {
    .mp-rail { display: none; }
    .mp-cat-menu { display: block; }
    .mp-content { padding: 16px; }
    .mp-search { max-width: none; flex-basis: 100%; }
    .mp-sort { margin-left: 0; }
    .mp-grid { grid-template-columns: 1fr; }
}
</style>
