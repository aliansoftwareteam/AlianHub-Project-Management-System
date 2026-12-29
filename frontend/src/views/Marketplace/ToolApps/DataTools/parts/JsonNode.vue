<template>
    <li class="dtk-node" :class="{ 'dtk-node--hit': matches.has(path) }">
        <div class="dtk-node-line">
            <button v-if="branch" type="button" class="dtk-node-toggle" :aria-expanded="isOpen" :aria-label="$t(isOpen ? 'DataTools.collapse' : 'DataTools.expand')" @click="toggle">
                {{ isOpen ? '▾' : '▸' }}
            </button>
            <span v-else class="dtk-node-toggle" aria-hidden="true"></span>
            <button v-if="name !== null" type="button" class="dtk-node-key" :title="$t('DataTools.copy_path_hint', { path })" @click="$emit('copy-path', path)">{{ name }}</button>
            <span v-if="name !== null" class="dtk-node-colon">:</span>
            <span v-if="branch" class="dtk-node-meta">{{ meta }}</span>
            <span v-else class="dtk-node-value" :class="`dtk-v-${kind}`">{{ preview(value) }}</span>
        </div>
        <ul v-if="branch && isOpen" class="dtk-node-children">
            <JsonNode
                v-for="entry in visible"
                :key="entry.key"
                :name="entry.isIndex ? `${entry.key}` : entry.key"
                :value="entry.value"
                :path="childPath(path, entry.key, entry.isIndex)"
                :matches="matches"
                :open-paths="openPaths"
                :expand-all="expandAll"
                @copy-path="$emit('copy-path', $event)"
            />
            <li v-if="entries.length > visible.length">
                <button type="button" class="dtk-link" @click="limit += PAGE">{{ $t('DataTools.show_more', { count: entries.length - visible.length }) }}</button>
            </li>
        </ul>
    </li>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { childPath, entriesOf, kindOf, preview } from '../lib/jsonTree';

defineOptions({ name: 'JsonNode' });

const props = defineProps({
    name: { type: String, default: null },
    value: { type: null, default: null },
    path: { type: String, required: true },
    matches: { type: Set, required: true },
    openPaths: { type: Set, required: true },
    expandAll: { type: Number, default: 0 },
});
defineEmits(['copy-path']);

const PAGE = 200;
const limit = ref(PAGE);
const kind = computed(() => kindOf(props.value));
const branch = computed(() => kind.value === 'array' || kind.value === 'object');
const entries = computed(() => entriesOf(props.value));
const visible = computed(() => entries.value.slice(0, limit.value));
const meta = computed(() => (kind.value === 'array' ? `[${entries.value.length}]` : `{${entries.value.length}}`));
const isOpen = ref(props.path === '$' || props.openPaths.has(props.path) || props.expandAll > 0);

watch(() => props.openPaths, (paths) => { if (paths.has(props.path)) isOpen.value = true; });
watch(() => props.expandAll, (n) => { isOpen.value = n > 0 || props.path === '$'; });

function toggle() { isOpen.value = !isOpen.value; }
</script>

<style scoped>
.dtk-node { list-style: none; }
.dtk-node-line { display: flex; align-items: baseline; gap: 4px; padding: 1px 4px; border-radius: var(--r-sm); }
.dtk-node--hit > .dtk-node-line { background: var(--warn-bg); }
.dtk-node-toggle { width: 16px; flex: none; border: none; background: none; padding: 0; cursor: pointer; color: var(--ink-2); font: inherit; }
.dtk-node-key { border: none; background: none; padding: 0; font: inherit; color: var(--brand); cursor: copy; }
.dtk-node-key:hover { text-decoration: underline; }
.dtk-node-colon, .dtk-node-meta { color: var(--ink-2); }
.dtk-node-value { word-break: break-all; color: var(--ink); }
.dtk-v-string { color: var(--ok-ink); }
.dtk-v-number { color: var(--agent-ink); }
.dtk-v-boolean, .dtk-v-null { color: var(--warn-ink); }
.dtk-node-children { margin: 0; padding-left: 16px; }
.dtk-link { border: none; background: none; padding: 2px 4px; font: inherit; color: var(--brand); cursor: pointer; }
</style>
