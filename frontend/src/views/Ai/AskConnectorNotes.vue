<template>
    <div v-if="choice.length" class="ask-apps__choice" role="group" :aria-label="$t('Ask.connector_choice_label')" data-test="ask-app-choice">
        <button
            v-for="app in choice"
            :key="app.provider"
            type="button"
            class="ah-btn ah-btn--sm"
            :class="chosen === app.provider ? 'ah-btn--primary' : 'ah-btn--secondary'"
            :disabled="Boolean(chosen) || busy"
            :aria-pressed="chosen === app.provider"
            data-test="ask-app-choose"
            @click="$emit('choose', app)"
        >{{ $t('Ask.connector_choice_use', { app: app.name }) }}</button>
    </div>
    <ul v-if="proposals.length || notes.length || blocked.length" class="ask-apps" data-test="ask-apps">
        <li v-for="(waiting, index) in proposals" :key="`waiting-${waiting.proposalId || index}`" class="ask-apps__row" data-test="ask-app-waiting">
            <ShellIcon :name="waiting.sent ? 'check' : 'inbox'" :size="13" />
            <span>{{ $t(proposalKey(waiting), { app: waiting.app }) }}</span>
            <router-link v-if="!waiting.sent" class="ask-apps__link" :to="{ name: 'AiInbox', params: { cid: companyId } }">{{ $t('Ask.connector_open_inbox') }}</router-link>
        </li>
        <li v-for="item in blocked" :key="`blocked-${item.tool}`" class="ask-apps__row ask-apps__row--blocked" :data-test="`ask-app-blocked-${item.tool}`">
            <span class="ask-apps__blocked-text">
                <ShellIcon name="alert" :size="13" />
                <span>{{ $t('Ask.connector_blocked', { tool: item.label, app: item.app }) }}</span>
            </span>
            <span class="ask-apps__blocked-control">
                <select
                    class="ah-input ask-apps__select"
                    :value="levels[item.tool] || BLOCKED"
                    :disabled="Boolean(saving) || !item.connectionId"
                    :aria-label="$t('Ask.connector_blocked_level', { tool: item.label })"
                    :data-test="`ask-app-blocked-level-${item.tool}`"
                    @change="choose(item, $event.target.value)"
                >
                    <option v-for="permission in PERMISSIONS" :key="permission" :value="permission">{{ $t(`Connectors.detail.permission_${permission}`) }}</option>
                </select>
                <span class="ah-small">{{ $t('Ask.connector_blocked_hint') }}</span>
            </span>
            <p v-if="failed[item.tool]" class="ah-field__error" role="alert">{{ failed[item.tool] }}</p>
        </li>
        <li v-for="(note, index) in notes" :key="`note-${note.provider}-${index}`" class="ask-apps__row ask-apps__row--note" data-test="ask-app-note">
            <ShellIcon name="alert" :size="13" />
            <span>{{ noteText(note) }}</span>
            <router-link v-if="CONNECT_CODES.includes(note.code)" class="ask-apps__link" :to="{ name: 'Connections', params: { cid: companyId } }">{{ $t('Ask.connector_open_connections') }}</router-link>
        </li>
    </ul>
</template>

<script setup>
import { computed, inject, reactive, ref, unref } from "vue";
import { useI18n } from "vue-i18n";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import { connectorApi } from "@/views/Integrations/connectorApi";
import { PERMISSIONS } from "@/views/Integrations/connectorCatalog";
import { connectorNoteKey } from "./askComposer";

defineOptions({ name: "AskConnectorNotes" });

const props = defineProps({
    connectors: { type: Object, default: () => ({}) },
    threadId: { type: String, default: "" },
    chosen: { type: String, default: "" },
    busy: { type: Boolean, default: false }
});

const emit = defineEmits(["retry", "choose"]);

const CONNECT_CODES = Object.freeze(["not_connected", "broken", "scope_missing"]);
const BLOCKED = "blocked";
const CHAT = "chat";

const { t } = useI18n();
const injectedCompany = inject("$companyId", "");
const companyId = computed(() => unref(injectedCompany));

const proposals = computed(() => (Array.isArray(props.connectors.proposals) ? props.connectors.proposals : []));
const notes = computed(() => (Array.isArray(props.connectors.notes) ? props.connectors.notes : []));
const blocked = computed(() => (Array.isArray(props.connectors.blocked) ? props.connectors.blocked : []));
const choice = computed(() => {
    const apps = props.connectors.choice && Array.isArray(props.connectors.choice.apps) ? props.connectors.choice.apps : [];
    return apps.filter((app) => app && app.provider && app.name);
});

const levels = reactive({});
const failed = reactive({});
const saving = ref("");

const proposalKey = (proposal) => {
    if (proposal.sent) return "Ask.connector_sent";
    return proposal.read ? "Ask.connector_read_waiting" : "Ask.connector_waiting";
};

/* A code the screen knows is said in the asker's language; any other keeps the server's own sentence. */
const noteText = (note) => {
    const key = connectorNoteKey(note.code);
    return key ? t(key, { app: note.app }) : String(note.text || "");
};

// "Allow for this chat" names this chat, so choosing it here is that chat's approval.
const choose = async (item, permission) => {
    levels[item.tool] = permission;
    failed[item.tool] = "";
    if (permission === BLOCKED) return;
    saving.value = item.tool;
    try {
        const change = permission === CHAT && props.threadId ? { permission, threadId: props.threadId } : { permission };
        await connectorApi.setTool(item.connectionId, item.tool, change);
        emit("retry");
    } catch (e) {
        levels[item.tool] = BLOCKED;
        failed[item.tool] = e.message || t("Ask.connector_blocked_failed");
    } finally {
        saving.value = "";
    }
};
</script>

<style>
.ask-apps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--sp-2); }
.ask-apps__row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sp-3); color: var(--ink); font: var(--text-small); }
.ask-apps__row--note { color: var(--ink-2); }
.ask-apps__row--blocked { flex-direction: column; align-items: flex-start; gap: var(--sp-2); }
.ask-apps__blocked-text, .ask-apps__blocked-control { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sp-3); }
.ask-apps__select { width: auto; min-width: 180px; }
.ask-apps__link { font-weight: 600; }
.ask-apps__choice { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
</style>
