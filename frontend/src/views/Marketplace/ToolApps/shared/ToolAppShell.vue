<template>
    <div class="tas" data-test="tool-app">
        <div v-if="!activeTool" class="tas-home">
            <div class="tas-header">
                <h1 class="tas-title">{{ $t(titleKey) }}</h1>
                <p class="tas-subtitle">{{ $t(subtitleKey) }}</p>
                <span class="tas-local-badge">
                    <ShellIcon name="lock" :size="12" />
                    {{ $t(localLabel) }}
                </span>
            </div>

            <input
                v-if="tools.length"
                v-model="query"
                type="search"
                class="ah-input tas-search"
                data-test="tool-search"
                :placeholder="$t('ToolApps.search_placeholder', { count: tools.length })"
                :aria-label="$t('ToolApps.search_label')"
            />

            <EmptyState v-if="!tools.length" data-test="tool-app-empty" :title="$t('ToolApps.coming_title')" :message="$t('ToolApps.coming_body')" />
            <p v-else-if="!sections.length" class="tas-none" data-test="tool-search-none">{{ $t('ToolApps.search_none', { query }) }}</p>

            <section v-for="section in sections" :key="section.key" class="tas-category">
                <h2 v-if="section.label" class="tas-cat-title">{{ $t(section.label) }}</h2>
                <div class="tas-tool-grid">
                    <button
                        v-for="tool in section.tools"
                        :key="tool.id"
                        type="button"
                        class="tas-tool-card"
                        :data-test="`tool-card-${tool.id}`"
                        @click="open(tool.id)"
                    >
                        <span class="tas-tool-icon" aria-hidden="true">{{ tool.icon }}</span>
                        <span class="tas-tool-name">{{ $t(tool.name) }}</span>
                        <span class="tas-tool-desc">{{ $t(tool.desc) }}</span>
                    </button>
                </div>
            </section>
        </div>

        <div v-else class="tas-workspace">
            <div class="tas-ws-topbar">
                <button type="button" class="tas-ws-back" data-test="tool-back" :title="$t('ToolApps.back')" :aria-label="$t('ToolApps.back')" @click="close">
                    <ShellIcon name="arrowLeft" :size="16" />
                </button>
                <h2 class="tas-ws-title">{{ $t(activeMeta.name) }}</h2>
            </div>
            <div class="tas-ws-body">
                <component :is="activeComponent" v-if="activeComponent" @done="deliver" @back="close" />
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, computed, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import EmptyState from '@/components/atom/EmptyState/EmptyState.vue';
import { deliverResult } from './download';
import { matchingTools } from './toolSearch';

const props = defineProps({
    titleKey: { type: String, required: true },
    subtitleKey: { type: String, required: true },
    tools: { type: Array, required: true },
    categories: { type: Array, default: () => [] },
    localLabel: { type: String, default: 'ToolApps.all_local' },
    defaultMime: { type: String, default: 'application/octet-stream' },
});

const { t } = useI18n();
const query = ref('');
const activeTool = ref(null);
const activeComponent = shallowRef(null);

const activeMeta = computed(() => props.tools.find((tool) => tool.id === activeTool.value));

const sections = computed(() => {
    if (query.value.trim()) {
        const found = matchingTools(props.tools, query.value, t);
        return found.length ? [{ key: 'results', label: '', tools: found }] : [];
    }
    const grouped = props.categories
        .map((cat) => ({ ...cat, tools: props.tools.filter((tool) => tool.category === cat.key) }))
        .filter((cat) => cat.tools.length);
    const known = new Set(props.categories.map((cat) => cat.key));
    const rest = props.tools.filter((tool) => !known.has(tool.category));
    return rest.length ? [...grouped, { key: 'other', label: 'ToolApps.cat_other', tools: rest }] : grouped;
});

let loadId = 0;
watch(activeTool, async (id) => {
    const mine = ++loadId;
    activeComponent.value = null;
    const tool = props.tools.find((entry) => entry.id === id);
    if (!tool) return;
    const mod = await tool.component();
    if (mine === loadId) activeComponent.value = mod.default;
});

function open(id) { activeTool.value = id; }
function close() { activeTool.value = null; }
function deliver(result) { deliverResult(result, props.defaultMime); }

defineExpose({ open, close });
</script>

<style scoped>
.tas { height: 100%; display: flex; flex-direction: column; overflow: hidden; }

.tas-home { flex: 1; overflow-y: auto; padding: 32px; max-width: 1040px; margin: 0 auto; width: 100%; }
.tas-header { margin-bottom: 20px; }
.tas-title { font-size: 24px; font-weight: 700; color: var(--ink); margin: 0 0 4px; }
.tas-subtitle { font-size: 14px; color: var(--ink-2); margin: 0 0 12px; }
.tas-local-badge { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--ok); background: var(--ok-bg); padding: 4px 10px; border-radius: 12px; }
.tas-search { width: 100%; max-width: 420px; margin-bottom: 24px; }
.tas-none { font-size: 14px; color: var(--ink-2); }

.tas-category { margin-bottom: 28px; }
.tas-cat-title { font-size: 13px; font-weight: 600; color: var(--ink-2); text-transform: uppercase; letter-spacing: 0.5px; margin: 0 0 12px; }
.tas-tool-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }

.tas-tool-card {
    display: flex; flex-direction: column; gap: 4px;
    padding: 16px; border-radius: 10px; border: 1px solid var(--border);
    background: var(--surface); cursor: pointer; text-align: left;
    transition: border-color 0.15s, box-shadow 0.15s;
}
.tas-tool-card:hover, .tas-tool-card:focus-visible { border-color: var(--brand); box-shadow: 0 2px 8px var(--shadow-ink); }
.tas-tool-icon { font-size: 20px; margin-bottom: 4px; }
.tas-tool-name { font-size: 14px; font-weight: 600; color: var(--ink); }
.tas-tool-desc { font-size: 12px; color: var(--ink-2); line-height: 1.4; }

.tas-workspace { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
.tas-ws-topbar { display: flex; align-items: center; gap: 12px; padding: 12px 24px; border-bottom: 1px solid var(--border); }
.tas-ws-back { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: none; border-radius: 8px; background: var(--surface); cursor: pointer; color: var(--ink-2); }
.tas-ws-back:hover { background: var(--border); }
.tas-ws-title { font-size: 16px; font-weight: 600; color: var(--ink); margin: 0; }
.tas-ws-body { flex: 1; overflow: auto; display: flex; flex-direction: column; }

@media (max-width: 600px) {
    .tas-home { padding: 16px; }
    .tas-tool-grid { grid-template-columns: 1fr; }
}
</style>
