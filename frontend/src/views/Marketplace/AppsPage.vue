<template>
    <div class="ah-page ap-wrap">
        <header class="ap-topbar">
            <div class="ap-heading">
                <h1 class="ap-title">{{ $t('Marketplace.apps') }}</h1>
                <p class="ap-lead">{{ $t('Marketplace.apps_lead') }}</p>
            </div>
            <router-link v-if="canManage && apps.length" :to="marketplace" class="ah-btn ah-btn--secondary ap-browse" data-test="ap-browse">
                <ShellIcon name="extension" :size="15" />{{ $t('Marketplace.apps_browse') }}
            </router-link>
        </header>

        <div class="ap-body">
            <ul v-if="loading" class="ap-grid" aria-busy="true" data-test="ap-loading">
                <li v-for="n in 3" :key="n" class="ap-card"><CardSkeleton :rows="2" /></li>
            </ul>

            <EmptyState
                v-else-if="loadFailed && !apps.length"
                data-test="ap-load-failed"
                :heading-level="2"
                :title="$t('Marketplace.load_failed_title')"
                :message="$t('Marketplace.load_failed_body')"
                :action-label="$t('Marketplace.retry')"
                @action="load"
            />

            <EmptyState
                v-else-if="!apps.length"
                data-test="ap-empty"
                :heading-level="2"
                :title="$t('Marketplace.apps_empty_title')"
                :message="canManage ? $t('Marketplace.apps_empty_manager') : $t('Marketplace.apps_empty_member')"
                :action-label="$t('Marketplace.apps_browse')"
                :action-allowed="canManage"
                @action="router.push(marketplace)"
            />

            <template v-else>
                <input
                    v-if="searchable"
                    v-model="search"
                    type="search"
                    class="ah-input ap-search"
                    :placeholder="$t('Marketplace.apps_search')"
                    :aria-label="$t('Marketplace.apps_search')"
                    data-test="ap-search"
                />
                <EmptyState v-if="!shown.length" data-test="ap-no-match" illustration="search" :heading-level="2" :title="$t('Marketplace.apps_no_match')" />
                <ul v-else class="ap-grid" data-test="ap-list">
                    <li v-for="app in shown" :key="app.pluginId">
                        <router-link :to="{ name: 'PluginPage', params: { cid, pluginId: app.pluginId } }" class="ap-card ap-card--link" :data-test="'ap-app-' + app.pluginId">
                            <PluginIcon :icon="app.icon" size="lg" colored />
                            <div class="ap-card-text">
                                <h2 class="ap-name">{{ app.name }}</h2>
                                <p v-if="app.description" class="ap-desc">{{ app.description }}</p>
                            </div>
                        </router-link>
                    </li>
                </ul>
            </template>
        </div>
    </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { useI18n } from 'vue-i18n';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import CardSkeleton from '@/components/atom/CardSkeleton/CardSkeleton.vue';
import EmptyState from '@/components/atom/EmptyState/EmptyState.vue';
import PluginIcon from './PluginIcon.vue';
import { useCanManagePlugins } from './pluginAccess';

const SEARCH_FROM = 7;

const route = useRoute();
const router = useRouter();
const store = useStore();
const { t, te } = useI18n();
const canManage = useCanManagePlugins();

const cid = computed(() => route.params.cid);
const marketplace = computed(() => ({ name: 'Marketplace', params: { cid: cid.value } }));
const loading = computed(() => !store.getters['plugins/loaded']);
const loadFailed = computed(() => store.getters['plugins/loadFailed']);

// AlianHub's own apps label themselves with a translation key; other apps ship plain text.
const nameOf = (label) => (te(label) ? t(label) : label);
const apps = computed(() => store.getters['plugins/installedApps']
    .map((app) => ({ ...app, name: nameOf(app.label) }))
    .sort((a, b) => a.name.localeCompare(b.name)));

const search = ref('');
const searchable = computed(() => apps.value.length >= SEARCH_FROM);
const shown = computed(() => {
    const term = searchable.value ? search.value.trim().toLowerCase() : '';
    return apps.value.filter((app) => `${app.name} ${app.description}`.toLowerCase().includes(term));
});

const load = () => store.dispatch('plugins/fetchPlugins');
onMounted(() => { if (loading.value || loadFailed.value) load(); });
</script>

<style scoped>
.ap-wrap { height: 100%; background: var(--surface); }
.ap-topbar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 16px 24px; border-bottom: 1px solid var(--border); }
.ap-heading { flex: 1; min-width: 200px; }
.ap-title { margin: 0; font-size: 20px; font-weight: 600; color: var(--ink); }
.ap-lead { margin: 4px 0 0; font-size: 13px; color: var(--ink-2); }

.ap-body { flex: 1; padding: 20px 24px; overflow-y: auto; }
.ah-input.ap-search { width: 100%; max-width: 360px; margin-bottom: 20px; }

.ap-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; margin: 0; padding: 0; list-style: none; }
.ap-card { display: flex; align-items: flex-start; gap: 14px; box-sizing: border-box; height: 100%; padding: 16px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); }
.ap-card--link { color: var(--ink); text-decoration: none; transition: border-color var(--t-state) var(--ease), background var(--t-state) var(--ease); }
.ap-card--link:hover { border-color: var(--brand); background: var(--surface-hover); }
.ap-card--link:focus-visible { outline: none; box-shadow: var(--focus); }
.ap-card-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ap-name { margin: 0; font-size: 15px; font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
.ap-desc { margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 13px; line-height: 1.5; color: var(--ink-2); }

@media (max-width: 767px) {
    .ap-topbar, .ap-body { padding: 16px; }
    .ap-grid { grid-template-columns: 1fr; }
    .ah-input.ap-search { max-width: none; }
}
</style>
