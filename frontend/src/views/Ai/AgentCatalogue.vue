<template>
    <Teleport to="body">
        <div class="aw-backdrop" @click.self="$emit('close')">
            <div class="ah-card aw ac" role="dialog" aria-modal="true" aria-labelledby="ac-title" @keydown.esc.stop="$emit('close')">
                <div class="aw__head">
                    <span class="ah-avatar ah-avatar--agent"><ShellIcon name="agent" :size="13" /></span>
                    <span id="ac-title" class="ah-h3">{{ $t('Ai.new_agent') }}</span>
                    <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="$t('AgentCatalogue.close')" @click="$emit('close')"><ShellIcon name="x" :size="15" /></button>
                </div>

                <div class="aw__body">
                    <section v-if="builderOpen" class="ac-builder">
                        <label class="ah-field__label" for="ac-describe">{{ $t('AgentCatalogue.builder_title') }}</label>
                        <textarea
                            id="ac-describe"
                            ref="describeField"
                            v-model="description"
                            data-test="builder-input"
                            class="ah-input ah-textarea"
                            maxlength="1000"
                            :placeholder="$t('AgentCatalogue.builder_placeholder')"
                            aria-describedby="ac-describe-hint"
                            @keydown.enter.ctrl.prevent="draft"
                            @keydown.enter.meta.prevent="draft"
                        ></textarea>
                        <div class="ac-builder__row">
                            <span id="ac-describe-hint" class="ah-field__hint">{{ $t('AgentCatalogue.builder_hint') }}</span>
                            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="builder-draft" :disabled="drafting || !canDraft" @click="draft">
                                {{ drafting ? $t('AgentCatalogue.builder_drafting') : $t('AgentCatalogue.builder_draft') }}
                            </button>
                        </div>
                        <div v-if="draftError" class="ah-field__error" role="alert">{{ draftError }}</div>
                    </section>
                    <p v-else class="ah-small ac-builder__off" data-test="builder-off">{{ builderOffText }} <ConnectAiHint /></p>

                    <div class="ac-browse">
                        <label class="ah-field__label" for="ac-search">{{ $t(builderOpen ? 'AgentCatalogue.templates_title' : 'AgentCatalogue.templates_title_only') }}</label>
                        <input id="ac-search" ref="searchField" v-model="query" data-test="catalogue-search" type="search" class="ah-input" :placeholder="$t('AgentCatalogue.search_placeholder')" />
                        <div class="ac-chips" role="group" :aria-label="$t('AgentCatalogue.categories')">
                            <button
                                v-for="option in categoryOptions"
                                :key="option.key || 'all'"
                                type="button"
                                class="ah-chip ac-chip"
                                :class="{ 'ac-chip--on': category === option.key }"
                                data-test="catalogue-chip"
                                :data-category="option.key"
                                :aria-pressed="category === option.key ? 'true' : 'false'"
                                @click="category = option.key"
                            >{{ option.label }}</button>
                        </div>
                        <div v-if="teamOptions.length" class="ac-team">
                            <label class="ah-field__label" for="ac-team">{{ $t('AgentCatalogue.team_filter') }}</label>
                            <select id="ac-team" v-model="teamKey" class="ah-input" data-test="catalogue-team">
                                <option value="">{{ $t('AgentCatalogue.team_any') }}</option>
                                <option v-for="option in teamOptions" :key="option.key" :value="option.key">{{ option.label }}</option>
                            </select>
                        </div>
                    </div>

                    <template v-if="teamKey">
                        <p v-if="needsKey" class="ah-small ac-team__key" data-test="catalogue-needs-key">{{ $t('AgentCatalogue.role_needs_key') }}</p>
                        <p v-if="!shownRoles.length" class="ah-empty">{{ $t('AgentCatalogue.no_match') }}</p>
                        <div v-else class="ac-grid">
                            <article v-for="role in shownRoles" :key="role.key" class="ac-card" data-test="catalogue-role" :data-role="role.key">
                                <div class="ac-card__head">
                                    <strong class="ac-card__name">{{ role.name }}</strong>
                                    <span class="ah-chip">{{ role.department }}</span>
                                </div>
                                <p class="ac-card__about">{{ role.summary }}</p>
                                <details class="ac-card__tools">
                                    <summary class="ah-small">{{ $t('AgentCatalogue.role_tools', { n: role.tools.length }, role.tools.length) }}</summary>
                                    <div class="ac-card__skills">
                                        <span v-for="tool in role.tools" :key="tool" class="ah-chip ah-chip--mono">{{ tool }}</span>
                                    </div>
                                </details>
                                <div class="ac-card__foot">
                                    <button
                                        type="button"
                                        class="ah-btn ah-btn--secondary ah-btn--sm"
                                        data-test="catalogue-role-pack"
                                        :aria-label="$t('AgentCatalogue.role_open_packs_named', { name: role.name })"
                                        @click="openPacks"
                                    >{{ $t('AgentCatalogue.role_open_packs') }}</button>
                                </div>
                            </article>
                        </div>
                    </template>
                    <p v-else-if="!shown.length" class="ah-empty">{{ $t('AgentCatalogue.no_match') }}</p>
                    <div v-else class="ac-grid">
                        <article v-for="tpl in shown" :key="tpl.slug" class="ac-card" :class="{ 'ac-card--blocked': blockOf(tpl, skillManifest) }" data-test="catalogue-card" :data-slug="tpl.slug">
                            <div class="ac-card__head">
                                <strong class="ac-card__name">{{ templateName(t, tpl) }}</strong>
                                <span class="ah-chip ah-chip--agent" :title="autonomyTip(t, tpl.autonomy)">{{ autonomyName(t, tpl.autonomy) }}</span>
                            </div>
                            <p class="ac-card__about">{{ templateAbout(t, tpl) }}</p>
                            <div v-if="tpl.skills.length" class="ac-card__skills">
                                <span v-for="key in tpl.skills" :key="key" class="ah-chip" :title="skillAbout(t, key)">{{ skillLabel(t, key) }}</span>
                            </div>
                            <p v-if="tpl.cadence" class="ah-small ac-card__line" data-test="catalogue-schedule">
                                <ShellIcon name="clock" :size="12" />{{ $t(`AgentCatalogue.cadence_${tpl.cadence}`) }} · {{ tpl.schedule ? $t('AgentCatalogue.schedule_report', { report: $t(`Ai.report_${tpl.schedule.report}`) }) : $t('AgentCatalogue.schedule_in_settings') }}
                            </p>
                            <p v-if="needsOf(tpl).length" class="ah-small ac-card__line" data-test="catalogue-needs">{{ $t('Ai.needs_line', { what: needsOf(tpl).join(' · ') }) }}</p>
                            <p v-if="blockOf(tpl, skillManifest)" class="ah-small ac-card__blocked">{{ $t(`AgentCatalogue.blocked_${blockOf(tpl, skillManifest)}`) }}</p>
                            <div class="ac-card__foot">
                                <button
                                    type="button"
                                    class="ah-btn ah-btn--secondary ah-btn--sm"
                                    data-test="catalogue-use"
                                    :disabled="Boolean(blockOf(tpl, skillManifest))"
                                    :aria-label="$t('AgentCatalogue.use_named', { name: templateName(t, tpl) })"
                                    @click="$emit('pick', templateToPrefill(t, tpl))"
                                >{{ $t('AgentCatalogue.use') }}</button>
                            </div>
                        </article>
                    </div>
                </div>

                <div class="aw__foot">
                    <button type="button" class="ah-btn ah-btn--secondary" data-test="start-blank" @click="$emit('pick', null)"><ShellIcon name="plus" :size="14" />{{ $t('AgentCatalogue.start_blank') }}</button>
                    <div class="ah-toolbar__spacer"></div>
                    <button type="button" class="ah-btn ah-btn--ghost" @click="$emit('close')">{{ $t('Ai.cancel') }}</button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup>
import { computed, getCurrentInstance, nextTick, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import ConnectAiHint from "@/components/molecules/AiUnavailable/ConnectAiHint.vue";
import { aiAvailability, AI_STATE } from "@/composable/aiAvailability";
import { useAgents } from "./useAgents";
import { autonomyName, autonomyTip, skillAbout, skillLabel } from "./plainLabels";
import { requirementsOf, indexSkills } from "./skillInputs";
import { blueprintName, fetchTeamPacks, teamName } from "@/utils/dispatcher";
import { CATALOGUE_CATEGORIES, CATALOGUE_TEMPLATES, blockOf, draftToPrefill, filterTemplates, templateAbout, templateName, templateToPrefill } from "./agentCatalogue";

defineOptions({ name: "AgentCatalogue" });

const emit = defineEmits(["close", "pick"]);

const MIN_DESCRIPTION = 12;

const { t, te } = useI18n();
const router = getCurrentInstance()?.proxy?.$router;
const { skillManifest, loadSkills, draftAgent } = useAgents();

const query = ref("");
const category = ref("");
const description = ref("");
const drafting = ref(false);
const draftError = ref("");
const describeField = ref(null);
const searchField = ref(null);

const categoryOptions = computed(() => [
    { key: "", label: t("AgentCatalogue.category_all") },
    ...CATALOGUE_CATEGORIES.map((key) => ({ key, label: t(`AgentCatalogue.category_${key}`) }))
]);

const shown = computed(() => filterTemplates(t, CATALOGUE_TEMPLATES, { query: query.value, category: category.value }));

const packs = ref([]);
const teamKey = ref("");
const teamOptions = computed(() => packs.value.flatMap((pack) => pack.teams.map((team) => ({
    key: `${pack.blueprint}/${team.team}`,
    blueprint: pack.blueprint,
    team: team.team,
    roles: team.roles,
    label: t("AgentCatalogue.team_option", { blueprint: blueprintName(t, te, pack.blueprint), team: teamName(t, te, team.team) })
}))));
const pickedTeam = computed(() => teamOptions.value.find((option) => option.key === teamKey.value) || null);
const shownRoles = computed(() => {
    const words = query.value.toLowerCase().split(/\s+/).filter(Boolean);
    return (pickedTeam.value?.roles || []).filter((role) => {
        const hay = `${role.name} ${role.department} ${role.summary}`.toLowerCase();
        return words.every((word) => hay.includes(word));
    });
});
const needsKey = computed(() => aiAvailability.state === AI_STATE.UNCONFIGURED);

const openPacks = () => {
    const picked = pickedTeam.value;
    emit("close");
    router?.push({ name: "AiTeamPacks", query: picked ? { blueprint: picked.blueprint, team: picked.team } : {} });
};

const NO_BUILDER = Object.freeze({
    [AI_STATE.OFF_INSTANCE]: "AgentCatalogue.builder_off",
    [AI_STATE.OFF_WORKSPACE]: "AgentCatalogue.builder_off",
    [AI_STATE.UNCONFIGURED]: "AgentCatalogue.builder_no_model"
});
const builderOpen = computed(() => !NO_BUILDER[aiAvailability.state]);
const builderOffText = computed(() => t(NO_BUILDER[aiAvailability.state] || "AgentCatalogue.builder_off"));
const canDraft = computed(() => description.value.trim().length >= MIN_DESCRIPTION);

const skillIndex = computed(() => indexSkills(skillManifest.value));
const needsOf = (tpl) => [
    ...(tpl.skills.length ? requirementsOf({ skills: tpl.skills }, skillIndex.value).map((code) => t(`Ai.req_${code}`)) : []),
    ...tpl.needs.map((code) => t(`AgentCatalogue.need_${code}`))
];

const draft = async () => {
    if (drafting.value || !canDraft.value) return;
    drafting.value = true;
    draftError.value = "";
    try {
        emit("pick", draftToPrefill(await draftAgent(description.value.trim())));
    } catch (error) {
        draftError.value = error.message;
    } finally {
        drafting.value = false;
    }
};

onMounted(async () => {
    await nextTick();
    (builderOpen.value ? describeField.value : searchField.value)?.focus();
    loadSkills().catch(() => []);
    fetchTeamPacks().then((data) => { packs.value = data?.packs || []; }).catch(() => { packs.value = []; });
});
</script>

<style>
@import "./style.css";
.ac { width: 760px; }
.ac-builder { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface-2); }
.ac-builder__row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ac-builder__row .ah-btn { margin-left: auto; }
.ac-builder__off { margin: 0; color: var(--ink-2); }
.ac-browse { display: flex; flex-direction: column; gap: 8px; }
.ac-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.ac-chip { cursor: pointer; border: 1px solid var(--hairline); }
.ac-chip:focus-visible { outline: none; box-shadow: var(--focus); }
.ac-chip--on { background: var(--brand-tint); color: var(--brand); border-color: var(--brand); }
.ac-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.ac-card { display: flex; flex-direction: column; gap: 6px; padding: 12px; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface); min-width: 0; transition: border-color var(--t-state) var(--ease); }
.ac-card:hover { border-color: var(--border); }
.ac-card--blocked { background: var(--surface-2); }
.ac-card__head { display: flex; align-items: flex-start; gap: 8px; flex-wrap: wrap; }
.ac-card__name { flex: 1 1 9em; min-width: 0; color: var(--ink); }
.ac-card__about { margin: 0; font: var(--text-small); color: var(--ink-2); }
.ac-card__skills { display: flex; flex-wrap: wrap; gap: 4px; }
.ac-card__line { display: flex; align-items: center; gap: 4px; margin: 0; color: var(--ink-2); }
.ac-card__blocked { margin: 0; color: var(--warn-ink); }
.ac-card__foot { margin-top: auto; padding-top: 4px; display: flex; }
.ac-card__tools summary { cursor: pointer; color: var(--ink-2); }
.ac-card__tools .ac-card__skills { margin-top: 6px; }
.ac-team { display: flex; flex-direction: column; gap: 4px; max-width: 320px; }
.ac-team__key { margin: 0; color: var(--ink-2); }
@media (max-width: 480px) {
    .ac-grid { grid-template-columns: 1fr; }
    .ac-builder__row .ah-btn { margin-left: 0; width: 100%; }
}
</style>
