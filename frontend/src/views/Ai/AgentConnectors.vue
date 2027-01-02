<template>
    <section class="ah-card ai-agent agcn" data-test="connectors">
        <div class="ah-label">{{ $t('AgentConnectors.title') }}</div>
        <p class="ai-lead ai-panel__lead">{{ $t('AgentConnectors.lead') }}</p>

        <p v-if="state === 'loading'" class="ai-ladder__rule" role="status" data-test="connectors-loading">{{ $t('Ai.loading') }}</p>
        <div v-else-if="state === 'failed'" role="alert" data-test="connectors-failed">
            <p class="ai-ladder__rule">{{ $t('AgentConnectors.load_failed') }}</p>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="connectors-retry" @click="$emit('retry')">{{ $t('AgentConnectors.retry') }}</button>
        </div>
        <template v-else>
            <p v-if="!offered.length" class="ai-ladder__rule" data-test="connectors-none">{{ $t('AgentConnectors.none_offered') }}</p>

            <div v-for="app in usable" :key="app.provider" class="agcn__app" :data-test="`connector-${app.provider}`">
                <label class="agcn__head">
                    <input type="checkbox" class="ah-check" :checked="ticksShown(app).length > 0" :disabled="disabled || (onlyOnPc(app) && !ticksShown(app).length)" :data-test="`connector-tick-${app.provider}`" @change="setProvider(app, $event.target.checked)" />
                    <span :id="`agcn-${app.provider}`" class="agcn__name">{{ app.name }}</span>
                    <span class="ah-small agcn__count">{{ $t('AgentConnectors.tools_ticked', { n: ticksShown(app).length, total: app.tools.length }) }}</span>
                </label>
                <p v-if="onlyOnPc(app)" class="ah-small agcn__note" :data-test="`connector-pc-only-${app.provider}`">{{ $t('AgentConnectors.pc_only', { app: app.name }) }}</p>
                <ul class="agcn__tools" role="group" :aria-labelledby="`agcn-${app.provider}`">
                    <li v-for="tool in app.tools" :key="tool.key">
                        <label class="agcn__tool">
                            <input type="checkbox" class="ah-check" :checked="ticksShown(app).includes(tool.key)" :disabled="disabled || (onlyOnPc(app) && !ticksShown(app).includes(tool.key))" :data-test="`connector-tool-${tool.key}`" @change="setTool(app.provider, tool.key, $event.target.checked)" />
                            <span class="agcn__label" :title="tool.live ? tool.description : tool.key">{{ labelOf(tool) }}</span>
                            <span v-if="tool.kind === 'write'" class="ah-chip ah-chip--sm ah-chip--warn" :data-test="`connector-write-${tool.key}`">{{ $t('AgentConnectors.write_needs_approval') }}</span>
                            <span v-else class="ah-chip ah-chip--sm">{{ $t('AgentConnectors.read') }}</span>
                            <span v-if="used.includes(tool.key)" class="ah-chip ah-chip--sm ah-chip--brand" :data-test="`connector-used-${tool.key}`">{{ $t('AgentConnectors.used_by_skills') }}</span>
                        </label>
                    </li>
                </ul>
            </div>

            <div v-for="group in withoutTool" :key="group.key" class="agcn__waiting" :data-test="`connectors-${group.key}`">
                <div class="ah-label">{{ $t(`AgentConnectors.${group.words}_title`, { n: group.apps.length }) }}</div>
                <p class="ah-small agcn__note">{{ $t(`AgentConnectors.${group.words}_lead`) }}</p>
                <ul class="agcn__waitlist">
                    <li v-for="app in group.apps" :key="app.provider" :data-test="`connector-waiting-${app.provider}`">
                        <RouterLink class="agcn__waitlink" :to="connectorPage(app.provider)" :title="$t('AgentConnectors.open_app', { app: app.name })" :data-test="`connector-connect-${app.provider}`">
                            <span>{{ app.name }}</span>
                            <span v-if="!['ok', 'not_connected'].includes(app.status)" class="agcn__waitstate">{{ statusOf(app) }}</span>
                        </RouterLink>
                    </li>
                </ul>
            </div>

            <div v-if="outOfReach.length" class="agcn__left" data-test="connectors-out-of-reach">
                <span class="ah-small">{{ $t('AgentConnectors.out_of_reach_lead') }}</span>
                <div v-for="{ app, tools } in outOfReach" :key="app.provider" class="agcn__leftrow" :data-test="`connector-kept-${app.provider}`">
                    <span class="agcn__name">{{ app.name }}</span>
                    <span class="ah-small">{{ tools.map((key) => key.slice(app.provider.length + 1)).join(', ') }}</span>
                    <button v-if="!disabled" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="$t('AgentConnectors.clear_named', { app: app.name })" :data-test="`connector-clear-${app.provider}`" @click="clearTools(app.provider, tools)">{{ $t('AgentConnectors.clear') }}</button>
                </div>
            </div>

            <div v-if="leftOver.length" class="agcn__left" data-test="connectors-not-offered">
                <span class="ah-small">{{ $t('AgentConnectors.not_offered_lead') }}</span>
                <div v-for="entry in leftOver" :key="entry.provider" class="agcn__leftrow">
                    <span class="ah-chip ah-chip--mono ah-chip--sm">{{ entry.provider }}</span>
                    <span class="ah-small">{{ $t('AgentConnectors.tools_kept', { n: entry.tools.length }) }}</span>
                    <button v-if="!disabled" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="$t('AgentConnectors.clear_named', { app: entry.provider })" :data-test="`connector-clear-${entry.provider}`" @click="clearTools(entry.provider, entry.tools)">{{ $t('AgentConnectors.clear') }}</button>
                </div>
            </div>
        </template>

        <p class="ai-ladder__rule">{{ $t('AgentConnectors.whose_connection') }}</p>
        <span v-if="hint" class="ah-field__hint">{{ hint }}</span>
    </section>
</template>

<script setup>
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { CONNECTOR_ROUTE } from "@/router/ai/customize";
import { notOffered, ticksOutOfReach, toolsTicked, withProvider, withTool, withoutTools } from "./agentConnectorTicks";

defineOptions({ name: "AgentConnectors" });

const props = defineProps({
    modelValue: { type: Array, default: () => [] },
    offered: { type: Array, default: () => [] },
    state: { type: String, default: "ready" },
    used: { type: Array, default: () => [] },
    disabled: { type: Boolean, default: false },
    hint: { type: String, default: "" },
    runsOn: { type: String, default: "server" },
});
const emit = defineEmits(["update:modelValue", "retry"]);

const { t, te } = useI18n();
const route = useRoute();

const leftOver = computed(() => notOffered(props.modelValue, props.offered));
const usable = computed(() => props.offered.filter((app) => app.tools.length));
const withoutTool = computed(() => {
    const apps = props.offered.filter((app) => !app.tools.length);
    return [
        { key: "not-connected", words: "not_connected", apps: apps.filter((app) => app.status !== "ok") },
        { key: "no-tools", words: "no_tools", apps: apps.filter((app) => app.status === "ok") },
    ].filter((group) => group.apps.length);
});
const outOfReach = computed(() => props.offered.map((app) => ({ app, tools: ticksOutOfReach(props.modelValue, app) })).filter((row) => row.tools.length));
const ticksShown = (app) => toolsTicked(props.modelValue, app.provider).filter((key) => app.tools.some((tool) => tool.key === key));

// A catalog tool's label is a Connectors.tool.* key, or its description for one added later; an MCP app's is the tool's own name.
const labelOf = (tool) => {
    if (tool.label && te(tool.label)) return t(tool.label);
    return tool.live ? tool.label || tool.key : tool.description;
};

// Only a job on its owner's PC reads an MCP app (Modules/Mcp/jobApps.js), so the server refuses a new tick for any other agent.
const onlyOnPc = (app) => Boolean(app.live) && props.runsOn !== "computer";

const statusOf = (app) => {
    const key = `AgentConnectors.status_${app.status}`;
    return te(key) ? t(key) : t("AgentConnectors.status_not_connected");
};

const connectorPage = (provider) => ({ name: CONNECTOR_ROUTE, params: { cid: route.params.cid, provider } });

const setProvider = (app, on) => emit("update:modelValue", withProvider(props.modelValue, app, on));
const setTool = (provider, key, on) => emit("update:modelValue", withTool(props.modelValue, provider, key, on));
const clearTools = (provider, keys) => emit("update:modelValue", withoutTools(props.modelValue, provider, keys));
</script>

<style>
.agcn__app { padding: 10px 0; border-bottom: 1px solid var(--hairline); }
.agcn__head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; cursor: pointer; }
.agcn__name { font: 600 13px/1.2 var(--font-ui); color: var(--ink); }
.agcn__count { color: var(--ink-2); }
.agcn__tools { list-style: none; margin: 6px 0 0 24px; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.agcn__tool { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 4px 6px; border-radius: var(--r-chip); cursor: pointer; font: var(--text-small); color: var(--ink); }
.agcn__tool:hover { background: var(--surface-hover); }
.agcn__label { min-width: 0; }
.agcn__note { margin: 4px 0 0 24px; color: var(--ink-2); }
.agcn__waiting { margin-top: 14px; }
.agcn__waiting .agcn__note { margin-left: 0; }
.agcn__waitlist { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.agcn__waitlink { display: inline-flex; align-items: center; gap: 6px; min-height: 28px; padding: 0 10px; border: 1px solid var(--hairline); border-radius: var(--r-chip); font: var(--text-small); color: var(--ink); text-decoration: none; }
.agcn__waitlink:hover { background: var(--surface-hover); }
.agcn__waitlink:focus-visible { outline: none; box-shadow: var(--focus); }
.agcn__waitstate { color: var(--warn-ink); }
.agcn__left { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
.agcn__leftrow { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
</style>
