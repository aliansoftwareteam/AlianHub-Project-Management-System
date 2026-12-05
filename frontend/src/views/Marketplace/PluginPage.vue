<template>
    <div class="ah-page pp-wrap">
        <div class="pp-topbar">
            <button class="pp-back" @click="goBack" :title="$t('Marketplace.back')" :aria-label="$t('Marketplace.back')">
                <span class="ah-mask-icon" :style="maskOf(backIcon)" aria-hidden="true"></span>
            </button>
            <h1 class="pp-title">{{ plugin?.name || $t('Marketplace.loading') }}</h1>
            <span v-if="plugin" class="pp-status-badge" :class="plugin.status">{{ plugin.status }}</span>
        </div>

        <div v-if="!plugin && !loading" class="pp-empty">{{ $t('Marketplace.plugin_not_found') }}</div>
        <div v-else-if="loading" class="pp-loading">{{ $t('Marketplace.loading') }}</div>

        <div v-else class="pp-body">
            <div class="pp-hero">
                <span class="pp-icon material-icons">{{ plugin.icon || 'extension' }}</span>
                <div class="pp-hero-info">
                    <h2 class="pp-name">{{ plugin.name }}</h2>
                    <p class="pp-desc">{{ plugin.description }}</p>
                </div>
            </div>

            <div class="pp-card">
                <h3 class="pp-card-title">{{ $t('Marketplace.plugin_about') }}</h3>
                <div class="pp-meta-grid">
                    <div class="pp-meta-item">
                        <span class="pp-meta-label">{{ $t('Marketplace.status') }}</span>
                        <span class="pp-meta-value">
                            <span class="pp-dot" :class="plugin.status"></span>
                            {{ plugin.status }}
                        </span>
                    </div>
                    <div class="pp-meta-item">
                        <span class="pp-meta-label">{{ $t('Marketplace.version') }}</span>
                        <span class="pp-meta-value">v{{ plugin.version }}</span>
                    </div>
                    <div class="pp-meta-item">
                        <span class="pp-meta-label">{{ $t('Marketplace.category') }}</span>
                        <span class="pp-meta-value pp-capitalize">{{ plugin.category }}</span>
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

            <div class="pp-card pp-actions-card">
                <button v-if="plugin.status === 'active'" class="mp-btn mp-btn--outline" @click="handleDeactivate">
                    {{ $t('Marketplace.deactivate') }}
                </button>
                <button v-else class="mp-btn" @click="handleActivate">
                    {{ $t('Marketplace.activate') }}
                </button>
                <button class="mp-btn mp-btn--outline mp-btn--danger" @click="handleUninstall">
                    {{ $t('Marketplace.uninstall') }}
                </button>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { apiRequest } from '@/services';
import { maskOf } from '@/utils/iconMask';

const route = useRoute();
const router = useRouter();
const store = useStore();
const cid = computed(() => route.params.cid);
const pluginId = computed(() => route.params.pluginId);
const backIcon = new URL('@/assets/images/svg/back_arrow.svg', import.meta.url).href;

const loading = ref(true);
const plugin = ref(null);

function goBack() {
    router.push({ name: 'Marketplace', params: { cid: cid.value } });
}

async function fetchData() {
    loading.value = true;
    try {
        const res = await apiRequest('get', `/api/v2/plugins/${pluginId.value}`);
        plugin.value = res?.data?.data || null;
    } catch {
        plugin.value = null;
    }
    loading.value = false;
}

async function handleActivate() {
    try {
        await apiRequest('post', `/api/v2/plugins/${pluginId.value}/activate`);
        await fetchData();
        store.dispatch('plugins/fetchPlugins');
    } catch { /* handled by toast */ }
}

async function handleDeactivate() {
    try {
        await apiRequest('post', `/api/v2/plugins/${pluginId.value}/deactivate`);
        await fetchData();
        store.dispatch('plugins/fetchPlugins');
    } catch { /* handled by toast */ }
}

async function handleUninstall() {
    try {
        await apiRequest('post', `/api/v2/plugins/${pluginId.value}/uninstall`);
        store.dispatch('plugins/fetchPlugins');
        router.push({ name: 'Marketplace', params: { cid: cid.value } });
    } catch { /* handled by toast */ }
}

onMounted(fetchData);
</script>

<style scoped>
.pp-wrap { display: flex; flex-direction: column; height: 100%; background: var(--surface); }
.pp-topbar { display: flex; align-items: center; gap: 12px; padding: 16px 24px; border-bottom: 1px solid var(--border); }
.pp-back { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: none; border-radius: 8px; background: var(--surface-raised); cursor: pointer; }
.pp-back .ah-mask-icon { width: 16px; height: 16px; background: var(--ink-muted); }
.pp-title { font-size: 18px; font-weight: 600; color: var(--ink); margin: 0; }
.pp-status-badge { font-size: 11px; font-weight: 500; padding: 2px 8px; border-radius: 10px; text-transform: capitalize; }
.pp-status-badge.active { background: var(--success-faint); color: var(--success); }
.pp-status-badge.inactive { background: var(--surface-raised); color: var(--ink-muted); }

.pp-loading, .pp-empty { text-align: center; color: var(--ink-muted); padding: 60px 24px; }

.pp-body { flex: 1; overflow-y: auto; padding: 24px; max-width: 720px; }

.pp-hero { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 24px; }
.pp-icon { font-size: 48px; color: var(--brand); }
.pp-hero-info { flex: 1; }
.pp-name { font-size: 20px; font-weight: 600; color: var(--ink); margin: 0 0 4px; }
.pp-desc { font-size: 14px; color: var(--ink-muted); line-height: 1.5; margin: 0; }

.pp-card { background: var(--surface-raised); border: 1px solid var(--border); border-radius: 10px; padding: 16px; margin-bottom: 16px; }
.pp-card-title { font-size: 13px; font-weight: 600; color: var(--ink); margin: 0 0 12px; text-transform: uppercase; letter-spacing: 0.5px; }

.pp-meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pp-meta-item { display: flex; flex-direction: column; gap: 2px; }
.pp-meta-label { font-size: 11px; color: var(--ink-muted); }
.pp-meta-value { font-size: 13px; color: var(--ink); font-weight: 500; display: flex; align-items: center; gap: 6px; }
.pp-capitalize { text-transform: capitalize; }

.pp-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.pp-dot.active { background: var(--success); }
.pp-dot.inactive { background: var(--ink-muted); }

.pp-perms { list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.pp-perms li { font-size: 12px; padding: 4px 10px; border-radius: 12px; background: var(--surface); color: var(--ink-muted); border: 1px solid var(--border); }

.pp-actions-card { display: flex; gap: 8px; }
.mp-btn { padding: 6px 14px; font-size: 13px; font-weight: 500; border: none; border-radius: 6px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.mp-btn:hover { opacity: 0.9; }
.mp-btn--outline { background: none; border: 1px solid var(--border); color: var(--ink-muted); }
.mp-btn--outline:hover { border-color: var(--ink); color: var(--ink); }
.mp-btn--danger:hover { border-color: var(--danger); color: var(--danger); }

@media (max-width: 767px) {
    .pp-meta-grid { grid-template-columns: 1fr; }
}
</style>
