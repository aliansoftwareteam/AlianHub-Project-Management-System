<template>
<div v-if="loading" class="ah-empty">{{ $t('Parity.loading') }}</div>

<template v-else-if="read.total">
    <div class="land__read">
        <p class="land__read-line">{{ readLine }}</p>
        <p class="land__read-sub">{{ $t('AiLanding.read_sub') }}</p>
    </div>

    <div class="land__cards">
        <button
            v-for="group in read.groups"
            :key="group.labelKey"
            type="button"
            class="land__card"
            :class="{ 'is-open': openKey === group.labelKey }"
            @click="openGroup(group)"
        >
            <span class="land__card-n">{{ group.tasks.length }}</span>
            <strong>{{ $t(`AiLanding.kind_${group.labelKey}`) }}</strong>
            <span>{{ $t(`Parity.work_${group.labelKey}`) }}</span>
        </button>

        <button
            v-if="read.needsPerson"
            type="button"
            class="land__card land__card--people"
            :class="{ 'is-open': openKey === 'people' }"
            @click="openPeople()"
        >
            <span class="land__card-n">{{ read.needsPerson }}</span>
            <strong>{{ $t('AiLanding.kind_person') }}</strong>
            <span>{{ peopleWhy }}</span>
        </button>
    </div>

    <p v-if="read.unshaped" class="land__rest">{{ restLine }}</p>

    <section v-if="openKey === 'people'" class="ah-card">
        <div class="ah-card__head">
            <span class="ah-h3">{{ $t('AiLanding.people_title') }}</span>
            <span class="parity-count">{{ $t('AiLanding.n_tasks', { n: read.needsPerson }) }}</span>
        </div>
        <div class="ah-card__body">
            <div v-for="entry in read.people.slice(0, PANEL_LIMIT)" :key="entry.task._id" class="land__row">
                <span class="land__row-key ah-mono">{{ entry.task.TaskKey || '—' }}</span>
                <span class="land__row-title">{{ entry.task.TaskName }}</span>
                <span class="land__row-to">{{ $t(`Parity.work_${entry.work.labelKey}`) }}</span>
            </div>
            <p class="land__trust-note">{{ $t('AiLanding.people_note') }}</p>
        </div>
    </section>

    <section v-else-if="openGroupRef" class="land__panel">
        <div class="land__panel-head">
            <span class="ah-h3">{{ $t('AiLanding.panel_title', { kind: $t(`AiLanding.kind_${openGroupRef.labelKey}`) }) }}</span>
            <span class="ah-toolbar__spacer"></span>
            <span class="parity-count">{{ $t('AiLanding.panel_showing', { n: panelTasks.length, total: openGroupRef.tasks.length }) }}</span>
        </div>
        <div class="land__panel-body">
            <div class="land__rows">
                <div v-for="row in rows" :key="row.taskId" class="land__row" :class="{ 'land__row--refused': !row.routed }">
                    <input v-if="row.routed" class="ah-check" type="checkbox" :checked="accepted.includes(row.taskId)" @change="acceptToggle(row)" />
                    <span v-else class="ah-dot ah-dot--warn"></span>
                    <span class="land__row-title">{{ row.title }}</span>
                    <span class="land__row-to">
                        <template v-if="row.routed">
                            <span class="ah-avatar ah-avatar--agent ah-avatar--sm"><ShellIcon name="agent" :size="11" /></span>
                            <strong>{{ row.agent.name }}</strong>
                        </template>
                        <strong v-else>{{ refusalText(t, row) }}</strong>
                    </span>
                </div>
            </div>

            <div class="land__trust">
                <span class="ah-label">{{ $t('AiLanding.before_start') }}</span>
                <dl>
                    <div><dt>{{ $t('AiLanding.will_touch') }}</dt><dd>{{ willTouch }}</dd></div>
                    <div><dt>{{ $t('AiLanding.wont_touch') }}</dt><dd>{{ wontTouch }}</dd></div>
                    <div><dt>{{ $t('AiLanding.est_cost') }}</dt><dd>{{ costLine }}</dd></div>
                    <div><dt>{{ $t('AiLanding.for_people') }}</dt><dd>{{ $t('AiLanding.n_tasks', { n: totals.forPeople }) }}</dd></div>
                </dl>
                <p class="land__trust-note">{{ $t('AiLanding.approval_note') }}</p>
            </div>

            <p v-if="startError" class="ah-field__error">{{ startError }}</p>

            <div class="land__actions">
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="!chosen.length || starting" @click="startAll">
                    {{ starting ? $t('Parity.starting') : $t('AiLanding.start_n', { n: chosen.length }) }}
                </button>
                <router-link class="ah-btn ah-btn--secondary ah-btn--sm" :to="{ name: 'AgentRouting', params: { cid: companyId } }">{{ $t('AiLanding.open_router') }}</router-link>
                <span class="land__cost">{{ $t('AiLanding.revert_note') }}</span>
            </div>
        </div>
    </section>
</template>

<div v-else class="land__sell">
    <h3>{{ $t('AiLanding.no_backlog_title') }}</h3>
    <p>{{ $t('AiLanding.no_backlog_body') }}</p>
    <router-link class="ah-btn ah-btn--primary ah-btn--sm" :to="{ name: 'Projects', params: { cid: companyId } }">{{ $t('AiLanding.no_backlog_action') }}</router-link>
</div>
</template>

<script setup>
import { computed, inject, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import { routeTasks, routingTotals } from "./agentFit";
import { refusalText } from "./fitText";
import { readLineKey } from "./backlogRead";

defineOptions({ name: "AskBacklog" });

const props = defineProps({
    loading: { type: Boolean, default: false },
    read: { type: Object, required: true },
    capped: { type: Boolean, default: false },
    agents: { type: Array, default: () => [] },
    runs: { type: Array, default: () => [] },
    manifest: { type: Object, default: () => ({}) },
    startRun: { type: Function, required: true }
});

const PANEL_LIMIT = 8;

const { t } = useI18n();
const $toast = useToast();
const companyId = inject("$companyId");

const openKey = ref("");
const accepted = ref([]);
const starting = ref(false);
const startError = ref("");

const readLine = computed(() => {
    const parts = props.read.groups.map((g) => t("AiLanding.read_part", { n: g.tasks.length, work: t(`AiLanding.kind_${g.labelKey}`) }));
    if (props.read.needsPerson) parts.push(t("AiLanding.read_part", { n: props.read.needsPerson, work: t("AiLanding.kind_person") }));
    return t(readLineKey({ capped: props.capped, hasParts: parts.length > 0 }), { n: props.read.total, parts: parts.join(t("AiLanding.read_join")) });
});

const restLine = computed(() => t("AiLanding.rest_line", { n: props.read.unshaped, work: t("AiLanding.kind_general") }));

const peopleWhy = computed(() => (props.read.whyKeys.length === 1
    ? t(`Parity.why_${props.read.whyKeys[0]}`)
    : t("AiLanding.why_mixed")));

const openGroupRef = computed(() => props.read.groups.find((g) => g.labelKey === openKey.value) || null);
const panelTasks = computed(() => (openGroupRef.value ? openGroupRef.value.tasks.slice(0, PANEL_LIMIT) : []));

const rows = computed(() => routeTasks({
    tasks: panelTasks.value,
    agents: props.agents,
    runs: props.runs,
    registryActions: props.manifest.actions || [],
    never: props.manifest.never || []
}));

const totals = computed(() => routingTotals(rows.value));
const chosen = computed(() => rows.value.filter((r) => r.routed && accepted.value.includes(r.taskId)));
const chosenTotals = computed(() => routingTotals(chosen.value));

const routedAgents = computed(() => chosen.value.map((r) => r.agent));

const listOf = (pick) => {
    const all = [...new Set(routedAgents.value.flatMap(pick))];
    return all.length ? all.slice(0, 4).join(", ") : t("AiLanding.nothing_listed");
};
const willTouch = computed(() => listOf((a) => a.will));
const wontTouch = computed(() => listOf((a) => a.wont));

const costLine = computed(() => (chosenTotals.value.priced
    ? t("Parity.about_usd", { usd: chosenTotals.value.usd.toFixed(2) })
    : t("Parity.cost_unknown")));

const openGroup = (group) => {
    openKey.value = openKey.value === group.labelKey ? "" : group.labelKey;
    startError.value = "";
    accepted.value = rows.value.filter((r) => r.routed).map((r) => r.taskId);
};
const openPeople = () => { openKey.value = openKey.value === "people" ? "" : "people"; };
const acceptToggle = (row) => {
    accepted.value = accepted.value.includes(row.taskId)
        ? accepted.value.filter((id) => id !== row.taskId)
        : accepted.value.concat(row.taskId);
};

const startAll = async () => {
    starting.value = true;
    startError.value = "";
    let done = 0;
    try {
        for (const row of chosen.value) {
            // Sequential on purpose: every run is a spend decision, and a refusal
            // half way through must leave the rest unstarted rather than racing.
            // eslint-disable-next-line no-await-in-loop
            await props.startRun({ agentId: row.agent.agentId, taskId: row.taskId, trigger: "assignment", note: row.agent.reason });
            done += 1;
        }
        $toast.success(t("AiLanding.started_n", { n: done }), { position: "top-right" });
        openKey.value = "";
    } catch (e) {
        startError.value = t("AiLanding.started_partial", { n: done, error: e.message });
    } finally {
        starting.value = false;
    }
};
</script>
