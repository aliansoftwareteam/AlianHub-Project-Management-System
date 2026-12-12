<template>
    <div class="ask-approval" data-test="ask-approval">
        <div v-if="status === 'pending' || (!view && !proposal.sent)" class="ask-approval__note">
            <ShellIcon name="inbox" :size="13" />
            <span v-if="appName">{{ $t(isRead ? 'Ask.connector_read_waiting_here' : 'Ask.connector_waiting_here', { app: appName }) }}</span>
            <router-link class="ask-approval__link" :to="{ name: 'AiInbox', params: { cid: companyId } }">{{ $t('Ask.connector_open_inbox') }}</router-link>
        </div>
        <div v-else-if="!view" class="ask-approval__note">
            <ShellIcon name="check" :size="13" />
            <span>{{ $t('Ask.connector_sent', { app: appName }) }}</span>
        </div>

        <template v-if="view">
            <ConnectorWriteCard :change="{ card: view.card, params: {} }" :waiting="false" />
            <ul v-if="view.targets.length" class="ask-approval__targets" data-test="ask-approval-targets">
                <li v-for="target in view.targets" :key="target.id">
                    {{ target.title ? $t('Ask.approval_acts_on', { name: target.title }) : $t('Ask.approval_name_unknown', { id: target.id }) }}
                </li>
            </ul>

            <div v-if="status === 'pending'" class="ask-approval__actions" role="group" :aria-label="$t('Ask.approval_actions')">
                <button type="button" class="ah-btn ah-btn--sm ah-btn--secondary" :disabled="busy" data-test="ask-approval-always" @click="decide('always')">{{ $t('Ask.approval_always') }}</button>
                <button v-if="view.inChat" type="button" class="ah-btn ah-btn--sm ah-btn--secondary" :disabled="busy" data-test="ask-approval-chat" @click="decide('chat')">{{ $t('Ask.approval_chat') }}</button>
                <button type="button" class="ah-btn ah-btn--sm ah-btn--primary" :disabled="busy" data-test="ask-approval-once" @click="decide('once')">{{ $t('Ask.approval_once') }}</button>
                <button type="button" class="ah-btn ah-btn--sm ah-btn--ghost" :disabled="busy" data-test="ask-approval-decline" @click="decide('decline')">{{ $t('Ask.approval_decline') }}</button>
            </div>

            <div v-else class="ask-approval__result" role="status" data-test="ask-approval-result">
                <p v-if="status === 'applying'" class="ah-small">{{ $t('Ask.approval_sending') }}</p>
                <p v-else-if="status === 'declined'" class="ah-small">{{ $t('Ask.approval_declined', { app: view.app }) }}</p>
                <p v-else-if="view.delivery && !view.delivery.ok" class="ah-field__error">{{ $t('Ask.approval_not_sent', { app: view.app, error: view.delivery.error }) }}</p>
                <template v-else-if="view.read && view.delivery">
                    <p class="ah-small">{{ $t('Ask.approval_read', { app: view.app }) }}</p>
                    <div class="ask-approval__answer">{{ view.delivery.answer }}</div>
                </template>
                <p v-else-if="view.delivery" class="ah-small">
                    {{ $t('Ask.approval_sent', { app: view.app }) }}
                    <a v-if="view.delivery.link" class="ask-approval__link" :href="view.delivery.link" target="_blank" rel="noopener noreferrer">{{ view.delivery.link }}</a>
                    <span v-else-if="view.delivery.answer" class="ask-approval__answer">{{ view.delivery.answer }}</span>
                </p>
                <p v-else class="ah-small">{{ $t('Ask.approval_closed') }}</p>
            </div>

            <p v-if="remembered" class="ah-small" data-test="ask-approval-remembered">{{ $t(REMEMBERED[remembered]) }}</p>
        </template>
        <p v-if="error" class="ah-field__error" role="alert" data-test="ask-approval-error">{{ error }}</p>
    </div>
</template>

<script setup>
import { computed, getCurrentInstance, inject, onBeforeUnmount, onMounted, ref, unref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import ConnectorWriteCard from "@/views/Inbox/ConnectorWriteCard.vue";
import { sendProposalDecision } from "@/composable/agentProposals";
import { AGENTS_CHANGED_EVENT, PROPOSAL_CHANGE } from "./agentFeed";

defineOptions({ name: "AskApprovalCard" });

const props = defineProps({ proposal: { type: Object, required: true } });

const REMEMBERED = Object.freeze({
    chat: "Ask.approval_remembered_chat",
    always: "Ask.approval_remembered_always",
    failed: "Ask.approval_remember_failed"
});
const RELOAD_DELAY_MS = 400;

const { t } = useI18n();
const injectedCompany = inject("$companyId", "");
const companyId = computed(() => unref(injectedCompany));
const instance = getCurrentInstance();

const view = ref(null);
const busy = ref(false);
const error = ref("");
const remembered = ref("");

const status = computed(() => (view.value ? view.value.status : ""));
const appName = computed(() => (view.value && view.value.app) || props.proposal.app || "");
const isRead = computed(() => Boolean(view.value ? view.value.read : props.proposal.read));

const load = async () => {
    try {
        const res = await apiRequest("get", `${env.AI_ASK_APPROVALS}/${encodeURIComponent(props.proposal.proposalId)}`);
        if (res?.data?.status && res.data.data) view.value = { targets: [], ...res.data.data };
    } catch {
        /* the note and its Inbox link still stand */
    }
};

const decide = async (choice) => {
    if (busy.value || status.value !== "pending") return;
    busy.value = true;
    error.value = "";
    const verb = choice === "decline" ? "decline" : "approve";
    const body = verb === "approve" ? { revision: view.value.revision, chatDecision: choice } : {};
    try {
        const res = await sendProposalDecision(view.value.proposalId, verb, body);
        if (!res?.data?.status) error.value = res?.data?.statusText || t("Ask.approval_failed");
        else remembered.value = res.data.data?.rememberFailed ? "failed" : res.data.data?.remembered || "";
    } catch (e) {
        error.value = e?.response?.data?.statusText || t("Ask.approval_failed");
    }
    await load();
    busy.value = false;
};

/* A decision made in the Inbox, or in another tab, reaches this card through the same signal the Inbox listens to. */
let timer = null;
const onAgentsChanged = (change) => {
    if (change?.kind !== PROPOSAL_CHANGE || (view.value && !["pending", "applying"].includes(status.value))) return;
    clearTimeout(timer);
    timer = setTimeout(load, RELOAD_DELAY_MS);
};
let socket = null;
const listen = (next) => {
    socket?.off?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
    socket = next && typeof next.on === "function" ? next : null;
    socket?.on(AGENTS_CHANGED_EVENT, onAgentsChanged);
};
watch(() => instance?.proxy?.$store?.getters?.["settings/getSocketInstance"], listen, { immediate: true });

onMounted(load);
onBeforeUnmount(() => {
    clearTimeout(timer);
    listen(null);
});
</script>

<style>
.ask-approval { display: flex; flex-direction: column; gap: var(--sp-3); width: 100%; min-width: 0; }
.ask-approval__note { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sp-3); }
.ask-approval__link { color: var(--brand); font-weight: 600; overflow-wrap: anywhere; }
.ask-approval__targets { list-style: none; margin: 0; padding: 0; color: var(--ink); font-weight: 600; overflow-wrap: anywhere; }
.ask-approval__actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
.ask-approval__result p { margin: 0; }
.ask-approval__answer { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 240px; overflow: auto; }
</style>
