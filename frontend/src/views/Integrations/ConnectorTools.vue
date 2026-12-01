<template>
    <div class="ct" data-test="cx-page-tools">
        <p class="ct__lead">{{ $t('Connectors.page.permissions_lead') }}</p>
        <p v-if="note" class="ah-field__hint ct__text" data-test="cx-tools-note">{{ note }}</p>

        <p v-if="state.loadError" class="ah-field__error" role="alert">{{ state.loadError }}</p>
        <p v-else-if="state.loading" class="ah-small ct__text">{{ $t('Connectors.detail.tools_loading') }}</p>
        <p v-else-if="listProblem" class="ct__problem" data-test="cx-tools-problem">
            <span>{{ listProblem }}</span>
            <button v-if="state.listStatus === 'unreachable'" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" data-test="cx-tools-retry" @click="state.load()">{{ $t('Connectors.detail.try_again') }}</button>
        </p>
        <p v-else-if="waitsForConnection" class="ah-small ct__text" data-test="cx-tools-connect-first">{{ $t('Connectors.detail.list_not_connected', { provider: name }) }}</p>
        <p v-else-if="!state.tools.length" class="ah-small ct__text">{{ $t('Connectors.detail.tools_none') }}</p>
        <template v-else>
            <section v-for="group in shownGroups" :key="group.id" class="ct__group" :data-test="`cx-tools-${group.id}`">
                <header class="ct__group-head">
                    <button type="button" class="ct__group-toggle" :aria-expanded="folded.has(group.id) ? 'false' : 'true'" :data-test="`cx-group-toggle-${group.id}`" @click="folded = toggled(folded, group.id)">
                        <span>{{ $t(`Connectors.detail.group_${group.id}`) }}</span>
                        <ShellIcon :name="folded.has(group.id) ? 'chevronRight' : 'chevronDown'" :size="14" />
                    </button>
                    <select
                        v-if="state.live && group.id !== 'gone'"
                        class="ah-input ct__group-select"
                        :value="groupLevel(group)"
                        :disabled="Boolean(state.busy)"
                        :aria-label="$t('Connectors.page.group_permission', { group: $t(`Connectors.detail.group_${group.id}`) })"
                        :data-test="`cx-group-permission-${group.id}`"
                        @change="chooseGroup(group, $event.target.value)"
                    >
                        <option v-for="permission in LEVELS" :key="permission" :value="permission">{{ $t(`Connectors.detail.permission_${permission}`) }}</option>
                        <option :value="CUSTOM">{{ $t('Connectors.page.custom') }}</option>
                    </select>
                </header>

                <ul v-if="!folded.has(group.id)" class="ah-card ct__list" role="list">
                    <li v-for="tool in group.tools" :key="tool.key" class="ct__row" :data-test="`cx-tool-${tool.key}`">
                        <div class="ct__line">
                            <span class="ct__name-cell">
                                <span class="ct__name">{{ state.toolName(tool) }}</span>
                                <span v-if="tool.on === false" class="ah-chip ah-chip--sm" :data-test="`cx-tool-unavailable-${tool.key}`">{{ $t('Connectors.detail.unavailable') }}</span>
                            </span>
                            <span class="ct__about" :class="{ 'is-open': opened.has(tool.key) }">{{ aboutTool(tool) }}</span>
                            <span
                                v-if="!tool.gone"
                                class="ct__levels"
                                role="group"
                                :aria-label="$t('Connectors.detail.permission_label', { tool: state.toolName(tool) })"
                                :data-test="`cx-tool-${state.live ? 'permission' : 'level'}-${tool.key}`"
                            >
                                <button
                                    v-for="permission in LEVELS"
                                    :key="permission"
                                    type="button"
                                    class="ct__level"
                                    :class="{ 'is-on': tool.permission === permission }"
                                    :aria-pressed="tool.permission === permission ? 'true' : 'false'"
                                    :aria-label="$t(`Connectors.detail.permission_${permission}`)"
                                    :title="$t(`Connectors.detail.permission_${permission}`)"
                                    :disabled="!state.live || Boolean(state.busy)"
                                    :data-test="`cx-tool-set-${tool.key}-${permission}`"
                                    @click="choose(tool, permission)"
                                >
                                    <ShellIcon :name="ICONS[permission]" :size="15" />
                                </button>
                            </span>
                            <button type="button" class="ct__more" :aria-expanded="opened.has(tool.key) ? 'true' : 'false'" :aria-label="$t('Connectors.page.tool_details', { tool: state.toolName(tool) })" :data-test="`cx-tool-more-${tool.key}`" @click="opened = toggled(opened, tool.key)">
                                <ShellIcon :name="opened.has(tool.key) ? 'chevronDown' : 'chevronRight'" :size="14" />
                            </button>
                        </div>
                        <div v-if="tool.changed && !tool.gone" class="ct__changed" :data-test="`cx-tool-changed-${tool.key}`">
                            <span class="ct__changed-text">{{ $t('Connectors.detail.changed') }}</span>
                            <button
                                type="button"
                                class="ah-btn ah-btn--ghost ah-btn--sm"
                                :disabled="Boolean(state.busy)"
                                :aria-label="$t('Connectors.detail.looked_at_named', { tool: state.toolName(tool) })"
                                :data-test="`cx-tool-looked-${tool.key}`"
                                @click="state.lookedAt(tool)"
                            >{{ $t('Connectors.detail.looked_at') }}</button>
                        </div>
                    </li>
                </ul>
            </section>
        </template>

        <p v-if="state.saveError" class="ah-field__error" role="alert" data-test="cx-tools-error">{{ state.saveError }}</p>
        <p class="ah-small ct__text ct__status" role="status">{{ state.saved }}</p>
    </div>
</template>

<script setup>
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import { PERMISSIONS, groupTools } from "./connectorCatalog";

defineOptions({ name: "ConnectorTools" });

const props = defineProps({
    name: { type: String, required: true },
    state: { type: Object, required: true },
    connected: { type: Boolean, default: false },
    toolsFrom: { type: String, default: "catalog" }
});

// "Allow for this chat" is chosen from a chat, never from this page.
const LEVELS = Object.freeze(PERMISSIONS.filter((permission) => permission !== "chat"));
const ICONS = Object.freeze({ allow: "checkCircle", approval: "hand", blocked: "ban" });
const CUSTOM = "custom";
const LIST_PROBLEMS = Object.freeze(["unreachable", "broken", "not_connected", "provider_off", "role_blocked", "approval_needed"]);

const { t } = useI18n();

const folded = ref(new Set());
const opened = ref(new Set());
const picking = ref(new Set());

const listProblem = computed(() => (props.state.live && LIST_PROBLEMS.includes(props.state.listStatus) ? t(`Connectors.detail.list_${props.state.listStatus}`, { provider: props.name }) : ""));
const waitsForConnection = computed(() => !props.state.live && props.toolsFrom === "connection");
const note = computed(() => {
    if (props.state.live) return props.toolsFrom === "reviewed" ? t("Connectors.page.custom_note") : "";
    if (props.toolsFrom === "reviewed") return t("Connectors.page.reviewed_note");
    return props.state.tools.length && !props.connected ? t("Connectors.page.preview_note") : "";
});

const aboutTool = (tool) => (tool.outside && tool.outside.description) || tool.description || "";

const shownGroups = computed(() => {
    const groups = groupTools(props.state.tools);
    return ["read", "write", "gone"].map((id) => ({ id, tools: groups[id] })).filter((group) => group.tools.length);
});

// Custom saves nothing: it leaves each tool's own level to be set one by one.
const groupLevel = (group) => {
    const same = group.tools.every((tool) => tool.permission === group.tools[0].permission);
    return same && LEVELS.includes(group.tools[0].permission) && !picking.value.has(group.id) ? group.tools[0].permission : CUSTOM;
};
const chooseGroup = (group, value) => {
    const next = new Set(picking.value);
    if (value === CUSTOM) next.add(group.id);
    else next.delete(group.id);
    picking.value = next;
    if (value !== CUSTOM) props.state.setGroup(group, value);
};
const toggled = (set, key) => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    return next;
};
const choose = (tool, permission) => {
    if (tool.permission !== permission) props.state.setPermission(tool, permission);
};
</script>

<style scoped>
.ct { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.ct__lead { margin: 0; font: var(--text-body); color: var(--ink-2); }
.ct__text { margin: 0; }
.ct__status { min-height: 1em; }
.ct__group-select { width: auto; min-width: 0; }
.ct__problem { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 10px 12px; border-radius: var(--r-card); background: var(--warn-bg); color: var(--warn-ink); font: var(--text-small); }
.ct__group { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.ct__group-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.ct__group-toggle { display: inline-flex; align-items: center; gap: 8px; padding: 0; border: 0; background: transparent; font: 600 13.5px/1.3 var(--font-ui); color: var(--ink); cursor: pointer; border-radius: var(--r-input); }
.ct__group-toggle:focus-visible, .ct__level:focus-visible, .ct__more:focus-visible { outline: none; box-shadow: var(--focus); }
.ct__list { list-style: none; margin: 0; padding: 0 14px; min-width: 0; }
.ct__row { display: flex; flex-direction: column; gap: 6px; padding: 10px 0; border-top: 1px solid var(--hairline); }
.ct__row:first-child { border-top: 0; }
.ct__line { display: grid; grid-template-columns: minmax(0, 220px) minmax(0, 1fr) auto auto; align-items: center; gap: 12px; }
.ct__name-cell { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.ct__name { font: var(--text-body); color: var(--ink); overflow-wrap: anywhere; }
.ct__about { font: var(--text-small); color: var(--ink-2); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ct__about.is-open { white-space: normal; overflow-wrap: anywhere; }
.ct__levels { grid-column: 3; display: inline-flex; gap: 2px; padding: 2px; border-radius: var(--r-input); background: var(--fill); }
.ct__level { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 28px; padding: 0; border: 1px solid transparent; border-radius: var(--r-chip); background: transparent; color: var(--ink-2); cursor: pointer; }
.ct__level.is-on { background: var(--surface); border-color: var(--border); color: var(--ink); }
.ct__level:disabled { cursor: default; }
.ct__more { grid-column: 4; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; background: transparent; color: var(--ink-2); cursor: pointer; border-radius: var(--r-input); }
.ct__changed { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 6px 8px; border-radius: var(--r-input); background: var(--warn-bg); }
.ct__changed-text { font: var(--text-small); color: var(--warn-ink); }
@media (max-width: 720px) {
    .ct__line { grid-template-columns: minmax(0, 1fr) auto auto; gap: 6px 10px; }
    .ct__about { grid-column: 1 / -1; grid-row: 2; }
    .ct__levels { grid-column: 2; grid-row: 1; }
    .ct__more { grid-column: 3; grid-row: 1; }
}
</style>
