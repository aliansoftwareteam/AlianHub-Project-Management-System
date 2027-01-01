<template>
    <div class="ai-computers" data-test="computers">
        <div class="ah-label">{{ $t('Ai.computers_title') }}</div>
        <div v-if="loadError" role="alert" data-test="computers-failed">
            <p class="ah-small ai-computers__empty">{{ loadError }}</p>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="computers-retry" @click="load">{{ $t('Ai.computers_retry') }}</button>
        </div>
        <p v-else-if="loaded && !computers.length" class="ah-small ai-computers__empty" data-test="computers-empty">{{ $t('Ai.computers_empty') }}</p>
        <ul v-else class="ai-computers__list">
            <li v-for="pc in computers" :key="pc._id" class="ai-computers__row" data-test="computer-row" :data-id="pc._id">
                <div class="ai-computers__text">
                    <span class="ai-computers__name" data-test="computer-name">{{ pc.name }}</span>
                    <span class="ah-small ai-computers__meta" data-test="computer-meta">{{ metaOf(pc) }}</span>
                </div>
                <button
                    type="button"
                    class="ah-btn ah-btn--ghost ah-btn--sm"
                    :disabled="busy"
                    :aria-label="$t('Ai.computers_remove_named', { name: pc.name })"
                    data-test="computer-remove"
                    @click="remove(pc)"
                >{{ $t('Ai.computers_remove') }}</button>
            </li>
        </ul>
    </div>
</template>

<script setup>
import { inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import moment from "moment";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import { AGENTS_CHANGED_EVENT } from "./agentFeed";

const COMPUTER_NOTES = new Set(["computer", "computer.removed"]);

const { t } = useI18n();
const $toast = useToast();
const socket = inject("$socket", null);

const computers = ref([]);
const loaded = ref(false);
const loadError = ref("");
const busy = ref(false);

const refusalOf = (e, fallback) => e?.response?.data?.statusText || e?.response?.data?.message || t(fallback);

const metaOf = (pc) => {
    const seen = pc.online ? t("Ai.computers_online") : (pc.lastSeenAt ? t("Ai.computers_seen", { when: moment(pc.lastSeenAt).fromNow() }) : t("Ai.computers_never_seen"));
    return pc.appVersion ? `${seen} · ${t("Ai.computers_version", { version: pc.appVersion })}` : seen;
};

const load = async () => {
    try {
        const res = await apiRequest("get", env.AGENT_COMPUTERS);
        if (!res?.data?.status) throw Object.assign(new Error(res?.data?.statusText || ""), { response: res });
        computers.value = res.data.data?.computers || [];
        loadError.value = "";
    } catch (e) {
        loadError.value = refusalOf(e, "Ai.computers_load_failed");
    } finally {
        loaded.value = true;
    }
};

const remove = async (pc) => {
    if (!window.confirm(t("Ai.computers_remove_confirm", { name: pc.name }))) return;
    busy.value = true;
    try {
        const res = await apiRequest("delete", `${env.AGENT_COMPUTERS}/${encodeURIComponent(pc._id)}`);
        if (!res?.data?.status) throw Object.assign(new Error(res?.data?.statusText || ""), { response: res });
        $toast.success(t("Ai.computers_removed", { name: pc.name }), { position: "top-right" });
        await load();
    } catch (e) {
        $toast.error(refusalOf(e, "Ai.computers_remove_failed"), { position: "top-right" });
    } finally {
        busy.value = false;
    }
};

const onAgentsChanged = (change) => { if (COMPUTER_NOTES.has(change?.kind) && !busy.value) load(); };
watch(() => socket?.value, (next, previous) => {
    previous?.off?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
    next?.on?.(AGENTS_CHANGED_EVENT, onAgentsChanged);
}, { immediate: true });
onBeforeUnmount(() => socket?.value?.off?.(AGENTS_CHANGED_EVENT, onAgentsChanged));
onMounted(load);
</script>

<style scoped>
.ai-computers { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border); }
.ai-computers__empty { margin: 4px 0 8px; color: var(--ink-2); }
.ai-computers__list { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.ai-computers__row { display: flex; align-items: center; gap: 12px; }
.ai-computers__text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.ai-computers__name { color: var(--ink); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai-computers__meta { color: var(--ink-2); }
</style>
