<template>
    <section class="ai-teams" data-test="teams">
        <p class="ai-lead">{{ $t('AgentTeams.lead') }}</p>

        <div v-if="loadError" class="ah-card ai-agent" role="alert" data-test="teams-failed">
            <p class="ai-lead">{{ loadError }}</p>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="teams-retry" @click="load">{{ $t('AgentTeams.retry') }}</button>
        </div>
        <div v-else-if="!loaded" class="ah-empty">{{ $t('Ai.loading') }}</div>

        <div v-else-if="!teams.length" class="ah-card ai-agent" data-test="teams-empty">
            <h3 class="ah-h3">{{ $t('AgentTeams.empty_title') }}</h3>
            <p class="ai-lead ai-teams__empty">{{ $t('AgentTeams.empty_lead') }}</p>
        </div>

        <div v-else class="ai-grid">
            <article v-for="team in teams" :key="team._id" class="ah-card ai-agent" data-test="team">
                <div class="ai-agent__top">
                    <span class="ah-avatar ah-avatar--agent ah-avatar--lg"><ShellIcon name="agent" :size="16" /></span>
                    <div class="ai-agent__id">
                        <div class="ai-agent__name">
                            <strong>{{ team.name }}</strong>
                            <span v-if="team.openJobs" class="ah-chip ah-chip--brand" data-test="team-working">{{ $t('AgentTeams.working') }}</span>
                            <span v-if="team.waitingForAdmin" class="ah-chip ah-chip--warn" data-test="team-waiting">{{ $t('AgentTeams.waiting_admin') }}</span>
                        </div>
                        <div v-if="team.description" class="ai-agent__scope">{{ team.description }}</div>
                    </div>
                </div>

                <ul class="ai-team__members" data-test="team-members">
                    <li v-for="member in team.agents" :key="`${member.role}-${member._id}`" class="ai-team__member">
                        <span class="ah-chip" :class="{ 'ah-chip--agent': member.role === 'lead' }">{{ $t(member.role === 'lead' ? 'AgentTeams.role_lead' : 'AgentTeams.role_helper') }}</span>
                        <router-link v-if="member.heldBack !== 'deleted'" class="ai-team__name" :to="{ name: 'AiAgent', params: { cid: companyId, id: member._id } }">{{ member.name }}</router-link>
                        <span v-else class="ai-team__name ai-team__name--gone">{{ $t('AgentTeams.removed') }}</span>
                        <span v-if="member.roleName" class="ah-small">{{ member.roleName }}</span>
                        <span v-if="member.heldBack === 'not_approved'" class="ah-chip ah-chip--warn">{{ $t('AgentTeams.held_not_approved') }}</span>
                        <span v-else-if="member.heldBack === 'paused'" class="ah-chip ah-chip--warn">{{ $t('AgentTeams.held_paused') }}</span>
                    </li>
                </ul>

                <div class="ai-agent__skills" data-test="team-skills">
                    <span v-for="skill in skillsOf(team)" :key="skill.key" class="ah-chip" :title="skillAbout(t, skill)">{{ skillLabel(t, skill) }}</span>
                    <span v-if="!skillsOf(team).length" class="ah-small">{{ $t('AgentTeams.skills_none') }}</span>
                </div>

                <div class="ai-team__last" data-test="team-last-job">
                    <div class="ah-label">{{ $t('AgentTeams.last_job') }}</div>
                    <template v-if="team.lastJob">
                        <p class="ai-team__what">{{ whatOf(team.lastJob) }}</p>
                        <p class="ah-small">{{ $t('AgentTeams.last_job_line', { status: statusOf(team.lastJob), when: whenOf(team.lastJob) }) }}</p>
                    </template>
                    <p v-else class="ah-small">{{ $t('AgentTeams.last_job_none') }}</p>
                </div>
            </article>
        </div>
    </section>
</template>

<script setup>
import { inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import { skillAbout, skillLabel } from "./plainLabels";
import { AGENTS_CHANGED_EVENT } from "./agentFeed";

defineOptions({ name: "AgentTeams" });

const RELOAD_ON = Object.freeze(["teams.changed", "run", "run.waiting"]);
const RELOAD_GAP_MS = 800;
const STATUSES = Object.freeze(["queued", "running", "waiting_approval", "done", "failed", "stopped", "skipped"]);

const { t } = useI18n();
const companyId = inject("$companyId", "");
const socket = inject("$socket", null);

const teams = ref([]);
const loaded = ref(false);
const loadError = ref("");
let reloadTimer = null;

const skillsOf = (team) => {
    const seen = new Map();
    (team.agents || []).forEach((member) => (member.skills || []).forEach((skill) => {
        if (skill && skill.key && !seen.has(skill.key)) seen.set(skill.key, skill);
    }));
    return [...seen.values()];
};

const whatOf = (job) => {
    if (job.task && job.task.name) return job.task.key ? `${job.task.key} ${job.task.name}` : job.task.name;
    return job.note || t("AgentTeams.last_job_untitled");
};
const statusOf = (job) => (STATUSES.includes(job.status) ? t(`AgentTeams.status_${job.status}`) : job.status);
const whenOf = (job) => (job.at ? new Date(job.at).toLocaleString() : "");

const load = async () => {
    try {
        const res = await apiRequest("get", env.AGENT_TEAMS);
        if (!res?.data?.status) throw new Error(res?.data?.statusText || "");
        teams.value = Array.isArray(res.data.data?.teams) ? res.data.data.teams : [];
        loadError.value = "";
    } catch (failure) {
        loadError.value = failure?.response?.data?.statusText || failure?.message || t("AgentTeams.load_failed");
    } finally {
        loaded.value = true;
    }
};

const onAgentsChanged = (change) => {
    if (!RELOAD_ON.includes(change?.kind)) return;
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(load, RELOAD_GAP_MS);
};
watch(() => socket?.value, (next, previous) => {
    previous?.off?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
    next?.on?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
}, { immediate: true });

onMounted(load);
onBeforeUnmount(() => {
    clearTimeout(reloadTimer);
    socket?.value?.off?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
});
</script>
