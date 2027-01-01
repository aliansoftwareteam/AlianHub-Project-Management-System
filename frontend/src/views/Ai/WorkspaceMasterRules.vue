<template>
    <section class="ah-card" data-test="workspace-master-rules" aria-labelledby="acct-master-rules-title">
        <div class="ah-card__head">
            <span id="acct-master-rules-title" class="ah-h3">{{ $t('MasterRules.title') }}</span>
            <span class="ah-mono acct-note">{{ mayChange ? $t('Accounts.policy_you_can_edit') : $t('Accounts.policy_read_only') }}</span>
        </div>
        <div class="ah-card__body">
            <p v-if="loadError" class="ah-field__error" role="alert" data-test="master-rules-load-error">{{ loadError }}</p>
            <div v-else class="acct-policy master-rules">
                <p class="acct-note">{{ $t('MasterRules.lead') }}</p>

                <div class="ah-field">
                    <label class="ah-field__label" for="acct-master-rules-words">{{ $t('MasterRules.words_label') }}</label>
                    <textarea
                        id="acct-master-rules-words"
                        v-model="words"
                        class="ah-input ah-textarea master-rules__words"
                        data-test="master-rules-words"
                        rows="6"
                        :maxlength="WORDS_MAX"
                        :readonly="!mayChange"
                        :placeholder="$t('MasterRules.words_placeholder')"
                    ></textarea>
                    <span class="ah-field__hint">{{ $t('MasterRules.words_count', { count: words.length, max: WORDS_MAX }) }}</span>
                </div>

                <fieldset class="master-rules__limits">
                    <legend class="ah-field__label">{{ $t('MasterRules.limits_title') }}</legend>
                    <p class="acct-note">{{ $t('MasterRules.limits_lead') }}</p>
                    <div v-for="kind in KINDS" :key="kind" class="master-rules__limit">
                        <label :for="`acct-master-limit-${kind}`">{{ $t(`MasterRules.kind_${kind}`) }}</label>
                        <select :id="`acct-master-limit-${kind}`" v-model="limits[kind]" class="ah-input master-rules__select" :data-test="`master-limit-${kind}`" :disabled="!mayChange">
                            <option v-for="choice in choicesFor(kind)" :key="choice" :value="choice">{{ $t(`MasterRules.choice_${choice}`) }}</option>
                        </select>
                    </div>
                </fieldset>

                <p class="acct-note" data-test="master-rules-changed">{{ changedText }}</p>

                <div v-if="mayChange" class="acct-policy__actions">
                    <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="master-rules-save" :disabled="saving || !dirty" @click="onSave">{{ $t('MasterRules.save') }}</button>
                    <span v-if="saved && !dirty" class="acct-note" role="status" data-test="master-rules-saved">{{ $t('Accounts.policy_saved') }}</span>
                </div>
                <p v-if="error" class="ah-field__error" role="alert" data-test="master-rules-error">{{ error }}</p>
            </div>
        </div>
    </section>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import { AGENTS_CHANGED_EVENT, MASTER_RULES_CHANGE } from "./agentFeed";

defineOptions({ name: "WorkspaceMasterRules" });

const KINDS = Object.freeze(["read", "files", "read_apps", "comment", "draft", "tasks", "send", "delete"]);
const READ_KINDS = Object.freeze(["read", "files", "read_apps"]);
const WORDS_MAX = 4000;

const { t } = useI18n();
const socket = inject("$socket", null);

const allowed = () => Object.fromEntries(KINDS.map((kind) => [kind, "self"]));
const words = ref("");
const limits = ref(allowed());
const kept = ref({ words: "", limits: allowed() });
const updatedBy = ref(null);
const updatedAt = ref(null);
const mayChange = ref(false);
const loadError = ref("");
const error = ref("");
const saving = ref(false);
const saved = ref(false);

const choicesFor = (kind) => (READ_KINDS.includes(kind) ? ["self", "never"] : ["self", "ask", "never"]);
const dirty = computed(() => words.value.trim() !== kept.value.words || KINDS.some((kind) => limits.value[kind] !== kept.value.limits[kind]));
const changedText = computed(() => {
    if (!updatedAt.value) return t("MasterRules.never_changed");
    const when = new Date(updatedAt.value).toLocaleString();
    return updatedBy.value && updatedBy.value.name ? t("MasterRules.changed_by", { name: updatedBy.value.name, when }) : t("MasterRules.changed_at", { when });
});

const onScreen = () => ({ words: words.value, limits: { ...limits.value } });
// `asked` is what the fields held when the request left: one changed since then keeps what the person wrote.
const take = (data, asked) => {
    const rules = data && typeof data === "object" && !Array.isArray(data) ? data : {};
    const stored = { ...allowed(), ...(rules.limits || {}) };
    kept.value = { words: typeof rules.words === "string" ? rules.words : "", limits: stored };
    if (words.value === asked.words) words.value = kept.value.words;
    KINDS.filter((kind) => limits.value[kind] === asked.limits[kind]).forEach((kind) => { limits.value[kind] = stored[kind]; });
    updatedBy.value = rules.updatedBy || null;
    updatedAt.value = rules.updatedAt || null;
    mayChange.value = rules.mayChange === true;
};

const statusTextOf = (failure, fallback) => failure?.response?.data?.statusText || failure?.response?.data?.message || fallback;

let wasRead = false;
const load = async () => {
    const asked = onScreen();
    try {
        const res = await apiRequest("get", env.AGENT_MASTER_RULES);
        if (!res?.data?.status) throw new Error(res?.data?.statusText || "");
        take(res.data.data, asked);
        wasRead = true;
        loadError.value = "";
    } catch (failure) {
        if (!wasRead) loadError.value = statusTextOf(failure, t("MasterRules.load_failed"));
    }
};

const onSave = async () => {
    saving.value = true;
    saved.value = false;
    error.value = "";
    const asked = onScreen();
    try {
        const res = await apiRequest("put", env.AGENT_MASTER_RULES, asked);
        if (!res?.data?.status) throw Object.assign(new Error(res?.data?.statusText || ""), { response: res });
        take(res.data.data, asked);
        saved.value = true;
    } catch (failure) {
        error.value = statusTextOf(failure, t("MasterRules.save_failed"));
    } finally {
        saving.value = false;
    }
};

const onAgentsChanged = (change) => { if (change?.kind === MASTER_RULES_CHANGE && !saving.value && !dirty.value) load(); };
watch(() => socket?.value, (next, previous) => {
    previous?.off?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
    next?.on?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
}, { immediate: true });
onBeforeUnmount(() => socket?.value?.off?.(AGENTS_CHANGED_EVENT, onAgentsChanged));
onMounted(load);
</script>

<style scoped>
.master-rules__words { min-height: 120px; resize: vertical; }
.master-rules__limits { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.master-rules__limit { display: flex; align-items: center; justify-content: space-between; gap: 12px; font: var(--text-body); color: var(--ink); }
.master-rules__select { width: auto; min-width: 140px; }
</style>
