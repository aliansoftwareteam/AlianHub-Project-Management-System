<template>
    <aside class="mc-info mc-jobs" data-test="agent-jobs">
        <div class="mc-info-top">
            <button v-if="openJob" type="button" class="mc-icon-btn" :title="$t('Chat.jobs_back')" :aria-label="$t('Chat.jobs_back')" data-test="agent-jobs-back" @click="openJob = null">
                <ShellIcon name="chevronLeft" :size="15" />
            </button>
            <span class="mc-info-title">{{ openJob ? jobTitle(openJob) : $t('Chat.jobs_title') }}</span>
            <button type="button" class="mc-icon-btn" :title="$t('Chat.close_details')" :aria-label="$t('Chat.close_details')" @click="$emit('close')"><MainChatIcon name="close" :size="15" /></button>
        </div>

        <div class="mc-info-body ah-scroll">
            <template v-if="!openJob">
                <p v-if="!jobs.length" class="ah-small mc-jobs-note" data-test="agent-jobs-empty">{{ $t('Chat.jobs_empty') }}</p>
                <ul v-else class="mc-jobs-list">
                    <li v-for="job in jobs" :key="job.runId">
                        <button type="button" class="mc-jobs-item" data-test="agent-job" :data-id="job.runId" @click="open(job)">
                            <span class="mc-jobs-item-title">{{ jobTitle(job) }}</span>
                            <span class="ah-small mc-jobs-meta">{{ $t('Chat.jobs_meta', { status: statusOf(job), turns: job.turns }, job.turns) }}</span>
                        </button>
                    </li>
                </ul>
            </template>

            <template v-else>
                <p class="ah-small mc-jobs-note" data-test="agent-job-read-only">{{ $t('Chat.jobs_read_only') }}</p>
                <router-link class="ah-btn ah-btn--secondary ah-btn--sm mc-jobs-link" :to="{ name: 'AiRun', params: { cid: companyRoute, runId: openJob.runId } }" data-test="agent-job-details">
                    {{ $t('Chat.jobs_details') }}
                </router-link>
                <p v-if="error" class="ah-small mc-jobs-error" data-test="agent-job-error">{{ error }}</p>
                <ol v-else class="mc-jobs-turns">
                    <li v-for="(turn, at) in turns" :key="at" class="mc-jobs-turn" :class="{ 'mc-jobs-turn--person': turn.from === 'person' }" data-test="agent-job-turn">
                        <span class="mc-jobs-who">{{ turn.from === 'person' ? $t('Chat.jobs_you') : (turn.agentName || agentName) }}</span>
                        <span class="mc-jobs-text">{{ turn.text }}</span>
                    </li>
                </ol>
            </template>
        </div>
    </aside>
</template>

<script setup>
import { computed, defineEmits, defineProps, inject, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import MainChatIcon from './MainChatIcon.vue';
import { fetchJobTalk } from '@/views/Ai/useRunnableAgents';
import { AGENTS_CHANGED_EVENT } from '@/views/Ai/agentFeed';

const props = defineProps({
    jobs: { type: Array, default: () => [] },
    agentName: { type: String, default: '' },
});
defineEmits(['close']);

const { t, te } = useI18n();
const route = useRoute();
const socket = inject('$socket', null);
const companyRoute = computed(() => String(route?.params?.cid || ''));

const openJob = ref(null);
const turns = ref([]);
const error = ref('');

const jobTitle = (job) => job.note || t('Chat.jobs_untitled');
const statusOf = (job) => (te(`Ai.run_status_${job.status}`) ? t(`Ai.run_status_${job.status}`) : job.status);

let lastRead = 0;
const load = async (job) => {
    lastRead += 1;
    const read = lastRead;
    try {
        const talk = await fetchJobTalk(job.runId);
        if (read !== lastRead) return;
        turns.value = talk;
        error.value = '';
    } catch (e) {
        if (read === lastRead && !turns.value.length) error.value = e?.response?.data?.statusText || t('Chat.jobs_load_failed');
    }
};

const open = (job) => {
    openJob.value = job;
    turns.value = [];
    error.value = '';
    load(job);
};

watch(() => props.jobs, (jobs) => {
    if (openJob.value && !jobs.some((job) => job.runId === openJob.value.runId)) openJob.value = null;
});

const onAgentsChanged = (change) => {
    if (change?.kind === 'run.talk' && openJob.value && String(change.runId) === openJob.value.runId) load(openJob.value);
};
watch(() => socket?.value, (next, previous) => {
    previous?.off?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
    next?.on?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
}, { immediate: true });
onBeforeUnmount(() => socket?.value?.off?.(AGENTS_CHANGED_EVENT, onAgentsChanged));
</script>

<style scoped>
.mc-jobs-note { margin: 0; color: var(--ink-2); }
.mc-jobs-error { margin: 0; color: var(--danger); }
.mc-jobs-list, .mc-jobs-turns { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--sp-3); }
.mc-jobs-item { width: 100%; text-align: left; display: flex; flex-direction: column; gap: var(--sp-1); padding: var(--sp-3); border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--ink); cursor: pointer; }
.mc-jobs-item:hover { background: var(--surface-2); }
.mc-jobs-item-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mc-jobs-meta { color: var(--ink-2); }
.mc-jobs-link { align-self: flex-start; }
.mc-jobs-turn { display: flex; flex-direction: column; gap: var(--sp-1); }
.mc-jobs-who { font-weight: 600; color: var(--ink); }
.mc-jobs-turn--person .mc-jobs-who { color: var(--ink-2); }
.mc-jobs-text { white-space: pre-wrap; color: var(--ink); }
</style>
