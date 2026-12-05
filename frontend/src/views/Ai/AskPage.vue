<template>
    <div class="ah-page parity-page">
        <AiSidebar />
        <div class="parity-page__main">
            <div ref="toolbarView" class="ah-toolbar ask-toolbar">
                <div class="ah-toolbar__title">{{ $t('AiLanding.title') }}</div>
                <button
                    v-if="tab === 'ask'"
                    ref="toggleView"
                    type="button"
                    class="ah-btn ah-btn--ghost ah-btn--sm ask-toolbar__toggle"
                    :class="{ 'is-on': historyOpen }"
                    aria-controls="ask-history"
                    :aria-expanded="historyOpen ? 'true' : 'false'"
                    :aria-label="historyOpen ? $t('Ask.threads_hide') : $t('Ask.threads_show')"
                    :title="`${historyOpen ? $t('Ask.threads_hide') : $t('Ask.threads_show')} (${shortcutHint('ask-sidebar', t)})`"
                    :aria-keyshortcuts="ariaKeyShortcuts('ask-sidebar')"
                    data-test="ask-history-toggle"
                    @click="toggleHistory"
                >
                    <ShellIcon name="sidebar" :size="15" />
                </button>
                <div class="ah-toolbar__spacer"></div>
                <div class="ah-tabs">
                    <button type="button" class="ah-tab" :class="{ 'is-active': tab === 'ask' }" @click="tab = 'ask'">{{ $t('AiLanding.tab_ask') }}</button>
                    <button type="button" class="ah-tab" :class="{ 'is-active': tab === 'agents' }" @click="tab = 'agents'">{{ $t('AiLanding.tab_agents') }}</button>
                </div>
                <AskMemoryButton />
            </div>

            <AiModelNotice />
            <AskDeleteDialog :thread="deleting" :busy="deleteBusy" @confirm="confirmDelete" @cancel="deleting = null" />

            <div class="ask-layout">
                <Transition name="ask-side-slide">
                    <AskHistory
                        v-if="sidebarShown"
                        ref="sidebarView"
                        :style="{ '--ask-side-top': `${sideTop}px` }"
                        :threads="threads"
                        :thread-id="threadId"
                        :loading="threadsLoading"
                        @open="openFromHistory"
                        @delete="deleteFromHistory"
                        @pin="pinFromHistory"
                        @rename="renameFromHistory"
                        @new="newFromHistory"
                        @keydown.esc.prevent="closeOnNarrow"
                    />
                </Transition>
                <div class="parity-page__body ah-scroll land ask-body" :class="{ 'ask-body--chat': inChat }">
                    <div class="land__col">
                        <div v-if="!inChat" class="land__hero">
                            <span class="land__glyph"><ShellIcon name="ai" :size="20" /></span>
                            <h1 class="land__title">{{ $t('AiLanding.headline') }}</h1>
                            <p class="land__sub">{{ $t('AiLanding.sub') }}</p>
                        </div>

                        <template v-if="tab === 'ask'">
                            <p class="ah-sr-only" aria-live="polite" data-test="ask-live">{{ announcement }}</p>
                            <p v-if="threadError" class="ah-field__error">{{ threadError }}</p>

                            <AskThread
                                v-if="turns.length"
                                :turns="turns"
                                :projects="sources.projects || []"
                                :project-id="projectId"
                                :thread-id="threadId"
                                :streaming="streaming"
                                :apps="composer.connectors.value"
                                @decide="decidePlan"
                                @retry="askAgain"
                                @choose="chooseApp"
                            />

                            <div class="ask-dock">
                                <AskComposer
                                    ref="composerView"
                                    v-model:question="question"
                                    v-model:mode="mode"
                                    v-model:project-id="projectId"
                                    :composer="composer"
                                    :projects="sources.projects || []"
                                    :reach="reach"
                                    :total="read.total"
                                    :models="models"
                                    :provider-ready="providerReady"
                                    :can-manage="canManage"
                                    :follow-up="turns.length > 0"
                                    :streaming="streaming"
                                    :skills-loading="skillsLoading"
                                    @submit="submit"
                                    @stop="stopAnswer"
                                    @error="error = $event"
                                    @new="startOver"
                                />
                                <p class="land__note">
                                    <span>{{ coded(sources.noteCode, sources.note) || $t('Ask.note_scope') }}</span>
                                    <span v-if="!providerReady" class="ah-chip ah-chip--warn ah-chip--sm">{{ $t('AiLanding.no_model_note') }}</span>
                                </p>
                                <p v-if="error" class="ah-field__error">{{ error }}</p>
                            </div>
                            <div ref="end" aria-hidden="true"></div>

                            <template v-if="!turns.length">
                                <AskStarters :project-name="scopedProjectName" @pick="useStarter" />
                                <AskBacklog
                                    :loading="loading"
                                    :read="read"
                                    :capped="read.total >= BACKLOG_LIMIT"
                                    :agents="agents"
                                    :runs="runs"
                                    :manifest="registryManifest"
                                    :start-run="startRun"
                                />
                            </template>
                        </template>

                        <template v-else>
                            <div v-if="loading" class="ah-empty">{{ $t('Parity.loading') }}</div>

                            <div v-else-if="!agents.length" class="land__sell">
                                <h3>{{ $t('AiLanding.no_agents_title') }}</h3>
                                <p>{{ $t('AiLanding.no_agents_body') }}</p>
                                <router-link v-if="canManage" class="ah-btn ah-btn--primary ah-btn--sm" :to="{ name: 'AiHub', params: { cid: companyId } }">{{ $t('AiLanding.no_agents_action') }}</router-link>
                                <p v-else class="land__sell-promise">{{ $t('AiLanding.no_agents_member') }}</p>
                                <span v-if="canManage" class="land__sell-promise">{{ $t('AiLanding.no_agents_promise') }}</span>
                            </div>

                            <template v-else>
                                <div class="land__agents">
                                    <article v-for="agent in agents" :key="agent._id" class="land__agent">
                                        <div class="land__agent-top">
                                            <span class="ah-avatar ah-avatar--agent ah-avatar--sm"><ShellIcon name="agent" :size="11" /></span>
                                            <strong>{{ agent.name }}</strong>
                                            <span class="ah-chip ah-chip--agent ah-chip--mono ah-chip--sm">{{ autonomyOf(agent.autonomy).key }}</span>
                                            <span v-if="agent.paused" class="ah-chip ah-chip--warn ah-chip--sm">{{ $t('Ai.paused') }}</span>
                                        </div>
                                        <div class="land__agent-skills">
                                            <span v-for="skill in agent.skills || []" :key="skill.key || skill" class="ah-chip ah-chip--sm">{{ skill.name || skill.key || skill }}</span>
                                        </div>
                                        <p class="land__agent-line">{{ writesLine(agent) }}</p>
                                        <p class="land__agent-line">{{ spendLine(agent) }}</p>
                                    </article>
                                </div>
                                <div class="land__actions">
                                    <router-link class="ah-btn ah-btn--secondary ah-btn--sm" :to="{ name: 'AiHub', params: { cid: companyId } }">{{ $t('AiLanding.manage_agents') }}</router-link>
                                    <router-link class="ah-btn ah-btn--secondary ah-btn--sm" :to="{ name: 'AiInbox', params: { cid: companyId } }">{{ $t('AiLanding.open_inbox') }}</router-link>
                                    <span class="land__cost">{{ $t('AiLanding.agents_note') }}</span>
                                </div>
                            </template>
                        </template>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import AiModelNotice from '@/components/molecules/AiUnavailable/AiModelNotice.vue';
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, unref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { useToast } from "vue-toast-notification";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import AiSidebar from "./AiSidebar.vue";
import AskMemoryButton from "./AskMemoryButton.vue";
import AskHistory from "./AskHistory.vue";
import AskDeleteDialog from "./AskDeleteDialog.vue";
import AskThread from "./AskThread.vue";
import AskComposer from "./AskComposer.vue";
import AskBacklog from "./AskBacklog.vue";
import AskStarters from "./AskStarters.vue";
import { useParity } from "./useParity";
import { useAgents, reasonOf, autonomyOf } from "./useAgents";
import { useAgentAccess } from "./agentAccess";
import { backlogRead, skillReach } from "./backlogRead";
import { messageKey } from "./askWhy";
import { takeAskHandoff } from "@/components/molecules/AdvanceSearch/askHandoff";
import { useAskConversation } from "./useAskConversation";
import { useAskComposer } from "./useAskComposer";
import { useStickToEnd } from "./useStickToEnd";
import { contextPayload } from "./askComposer";
import { providerLabel } from "@/views/Integrations/connectorLabels";
import { ariaKeyShortcuts, bindShortcut, hasOpenDialog, isMacPlatform, shortcutHint, shortcutKey } from "@/composable/shortcuts";

defineOptions({ name: "AskPage" });

/* The server caps /routable at 100, so a full page is a window on the backlog
 * rather than the whole of it, and the headline has to say which it is. */
const BACKLOG_LIMIT = 100;

const { t, te } = useI18n();
const $toast = useToast();
const companyId = inject("$companyId");
const userId = inject("$userId", "");
const { agents, registryManifest, runs, routable, loadAgents, loadRegistry, loadRuns, loadRoutable, startRun } = useParity();
const { spend, skillManifest, loadSkills, loadSpend } = useAgents();
const { canManage, canBuild, seesSkills } = useAgentAccess();
// The server refuses the skill list to anyone without either right; the rights can arrive after mount.
const maySeeSkills = computed(() => seesSkills.value || canBuild.value);
const skillsLoading = ref(false);
let skillsRequested = false;
const requestSkills = async () => {
    if (skillsLoading.value) return;
    skillsLoading.value = true;
    try {
        await loadSkills();
    } catch {
        /* the list stays empty; typing / again asks once more */
    } finally {
        skillsLoading.value = false;
    }
};
// Typing / with no skills yet asks again, so one failed load does not leave the list empty until a reload.
const needSkills = () => {
    if (maySeeSkills.value && !skillManifest.value.length) requestSkills();
};
watch(maySeeSkills, (allowed) => {
    if (!allowed || skillsRequested) return;
    skillsRequested = true;
    requestSkills();
}, { immediate: true });
const { turns, threadId, threads, threadsLoading, streaming, announcement, send, chooseApp, plan, decidePlan, stop, newQuestion, loadThreads, openThread, removeThread, renameThread, pinThread, seed, resumeOpen } = useAskConversation({ t, keepAs: unref(companyId) ? `${unref(companyId)}:${unref(userId)}` : "" });

const route = useRoute();
const router = useRouter();
const tab = ref("ask");
const question = ref(typeof route?.query?.q === "string" ? route.query.q : "");
const mode = ref("ask");
const projectId = ref("");
const error = ref("");
const composerView = ref(null);
const questionBox = computed(() => composerView.value?.box || null);
const end = ref(null);
const wide = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(min-width: 768px)").matches;
// The sidebar starts closed every time Ask opens (a refresh, a new sign-in, coming back to the page) and when the tab changes.
const historyOpen = ref(false);
const sidebarShown = computed(() => historyOpen.value && tab.value === "ask");
const toolbarView = ref(null);
const toggleView = ref(null);
const sidebarView = ref(null);
const sideTop = ref(0);
const threadError = ref("");
const handedOff = takeAskHandoff(question.value);
if (handedOff) {
    seed(question.value, handedOff);
    question.value = "";
}
const sources = ref({});
const models = ref([]);
const loading = ref(true);

const read = computed(() => backlogRead(routable.value));
const reach = computed(() => skillReach(skillManifest.value, routable.value));
const openConnections = () => router && router.push({ name: "Connections", params: { cid: unref(companyId) } });
const composer = useAskComposer({ question, box: questionBox, skills: reach, companyId, projectId, label: (id) => providerLabel(t, te, id), onConnect: openConnections, needSkills });
const scopedProjectName = computed(() => ((sources.value.projects || []).find((p) => p.id === projectId.value) || {}).name || "");

const providerReady = computed(() => sources.value.configured !== false);
const inChat = computed(() => tab.value === "ask" && turns.value.length > 0);
useStickToEnd(end, turns);

const writesLine = (agent) => {
    const writes = (registryManifest.value.actions || []).filter((a) => a.write);
    const allowed = Array.isArray(agent.allowedActions) && agent.allowedActions.length ? agent.allowedActions : null;
    const will = writes.filter((a) => !allowed || allowed.includes(a.key)).map((a) => a.label);
    return will.length ? t("AiLanding.agent_will", { what: will.slice(0, 3).join(", ") }) : t("AiLanding.agent_reads_only");
};

const spendLine = (agent) => {
    const row = (spend.value.agents || []).find((a) => a.agentId === String(agent._id));
    return row && row.runs ? t("Ai.month_runs", { runs: row.runs, usd: Number(row.usd || 0).toFixed(2) }, Number(row.runs) || 0) : t("Ai.no_runs_month");
};

const coded = (code, sentence) => (messageKey(code) ? t(messageKey(code)) : sentence || "");

const focusQuestion = () => nextTick(() => questionBox.value && questionBox.value.focus());

// F puts the caret at the end of the question box, so typing goes on from what is already there.
const focusQuestionByKey = () => {
    const box = questionBox.value;
    if (tab.value !== "ask" || !box) return false;
    closeOnNarrow();
    box.focus();
    const end = String(box.value || "").length;
    if (typeof box.setSelectionRange === "function") box.setSelectionRange(end, end);
    return true;
};

const submit = async () => {
    const asked = question.value.trim().replace(/[ \t]{2,}/g, " ");
    if (!asked || streaming.value) return;
    error.value = "";
    question.value = "";
    const explicit = composer.body();
    const chosen = composer.skill.value;
    const mentions = [...composer.chips.value, ...(chosen ? [{ kind: "skill", id: chosen.key, title: chosen.name }] : [])];
    composer.reset();
    if (mode.value === "plan") await plan({ sentence: asked, projectId: projectId.value });
    else await send({ question: asked, mode: mode.value, projectId: projectId.value, mentions, ...explicit });
};

// A level chosen for a Blocked tool asks the same question again in the same chat, so the tool runs under it.
const askAgain = (turn) => send({ question: turn.question, mode: turn.mode || mode.value, projectId: projectId.value, mentions: turn.mentions || [], context: contextPayload(turn.mentions || []), skill: (turn.request && turn.request.skill) || "" });

const useStarter = (prompt) => {
    question.value = prompt;
    composer.close();
    nextTick(() => {
        const box = questionBox.value;
        if (!box) return;
        box.focus();
        box.setSelectionRange(prompt.length, prompt.length);
    });
};

const stopAnswer = () => {
    stop();
    focusQuestion();
};

const routedThread = () => String(route?.params?.threadId || "");
const onAskRoute = () => Boolean(router) && route?.name === "AiAsk";
const threadRoute = (id) => ({ name: "AiAsk", params: { ...route.params, threadId: id } });
const showThreadInUrl = () => {
    if (onAskRoute() && routedThread() !== threadId.value) router.replace(threadRoute(threadId.value));
};

const clearChat = () => {
    newQuestion();
    composer.reset();
    threadError.value = "";
    question.value = "";
    focusQuestion();
};

const startOver = () => (onAskRoute() && routedThread() ? router.push(threadRoute("")) : clearChat());

const loadThread = async (id) => {
    threadError.value = await openThread(id);
    if (threadError.value) showThreadInUrl();
    else focusQuestion();
};

// On a phone the sidebar lies over the chat from the toolbar's lower edge, which the toolbar's own height decides.
const placeSidebar = () => {
    if (!wide()) sideTop.value = toolbarView.value ? toolbarView.value.getBoundingClientRect().bottom : 0;
};

// Opening the sidebar by hand puts focus on the open thread, so the arrow keys and Enter work at once.
const toggleHistory = () => {
    historyOpen.value = !historyOpen.value;
    placeSidebar();
    if (historyOpen.value) nextTick(() => sidebarView.value?.focusActive());
};

const openSidebar = async () => {
    if (historyOpen.value) return;
    historyOpen.value = true;
    placeSidebar();
    await nextTick();
};

watch(tab, () => { historyOpen.value = false; });

const closeOnNarrow = () => {
    if (!wide()) historyOpen.value = false;
};

const closeHistoryOutside = (event) => {
    if (wide() || !historyOpen.value) return;
    // The row menu and the delete dialog are drawn on the page body, outside the sidebar, yet belong to it.
    const inside = Boolean(event.target.closest?.(".ask-side__menu, .ask-del__backdrop"))
        || [sidebarView.value?.$el, toggleView.value].some((el) => el && el.contains(event.target));
    if (!inside) historyOpen.value = false;
};

const openFromHistory = (id) => {
    closeOnNarrow();
    return onAskRoute() && routedThread() !== id ? router.push(threadRoute(id)) : loadThread(id);
};

const newFromHistory = () => {
    closeOnNarrow();
    return startOver();
};

watch(threadId, showThreadInUrl);
// Null away from Ask, so leaving the page never clears the conversation it keeps for the way back.
watch(() => (route?.name === "AiAsk" ? routedThread() : null), (id) => {
    if (id === null || id === threadId.value) return;
    if (id) loadThread(id);
    else clearChat();
});

const openAddressedThread = async () => {
    const id = routedThread();
    if (id && id !== threadId.value) return loadThread(id);
    await resumeOpen();
    return showThreadInUrl();
};

const toastFailure = (message) => {
    if (message) $toast.error(message, { position: "top-right" });
};

const pinFromHistory = async (item, pinned) => toastFailure(await pinThread(item.id, pinned));

const renameFromHistory = async (item, title) => toastFailure(await renameThread(item.id, title));

const deleting = ref(null);
const deleteBusy = ref(false);

const deleteFromHistory = (item) => {
    deleting.value = item;
};

const confirmDelete = async (item) => {
    const next = sidebarView.value?.neighbourOf(item.id) || "";
    deleteBusy.value = true;
    const failed = await removeThread(item.id);
    deleteBusy.value = false;
    deleting.value = null;
    if (failed) toastFailure(failed);
    else $toast.success(t("Ask.thread_deleted"), { position: "top-right" });
    // The dialog hands the focus back to the row it came from; that row is gone now, so the next one takes it.
    await nextTick();
    if (!failed && next) sidebarView.value?.focusRow(next);
};

// F2 renames the thread whose row has focus in the sidebar, or else the open thread.
const renameByKey = async (event) => {
    const row = event.target?.closest?.("[data-thread-id]");
    const id = row ? row.dataset.threadId : threadId.value;
    const item = threads.value.find((thread) => thread.id === id);
    if (!item) return;
    event.preventDefault();
    await openSidebar();
    sidebarView.value?.startRename(item);
};

const isMod = (event) => (isMacPlatform() ? event.metaKey : event.ctrlKey);
const pressed = (event, id) => isMod(event) && event.shiftKey && !event.altKey && String(event.key || "").toLowerCase() === shortcutKey(id);

// A key a menu, a dialog or the rename box has already taken is left to it.
const onAskKey = (event) => {
    if (tab.value !== "ask" || event.isComposing || event.defaultPrevented || hasOpenDialog()) return;
    if (pressed(event, "ask-new-thread")) {
        event.preventDefault();
        closeOnNarrow();
        startOver();
    } else if (pressed(event, "ask-sidebar")) {
        event.preventDefault();
        toggleHistory();
    } else if (event.key === shortcutKey("ask-rename") && !event.target?.closest?.(".ask-side__rename")) {
        renameByKey(event);
    } else if (event.key === shortcutKey("ask-stop") && streaming.value) {
        event.preventDefault();
        stopAnswer();
    }
};

let unbindFocusKey = () => {};

onBeforeUnmount(() => {
    stop();
    document.removeEventListener("pointerdown", closeHistoryOutside);
    document.removeEventListener("keydown", onAskKey);
    unbindFocusKey();
});

onMounted(async () => {
    document.addEventListener("pointerdown", closeHistoryOutside);
    document.addEventListener("keydown", onAskKey);
    unbindFocusKey = bindShortcut("ask-focus", focusQuestionByKey);
    // A phone would raise its keyboard over the page, so only a screen with a mouse or keyboard starts in the box.
    if (!window.matchMedia?.("(pointer: coarse)").matches) focusQuestionByKey();
    loadThreads();
    openAddressedThread();
    composer.loadConnectors();
    const [sourceRes, modelRes] = await Promise.all([
        apiRequest("get", env.AI_ASK_SOURCES).catch(() => null),
        apiRequest("get", `${env.AGENT_MODELS}?configured=true`).catch(() => null)
    ]);
    if (sourceRes?.data?.status) sources.value = sourceRes.data.data || {};
    if (modelRes?.data?.status) models.value = modelRes.data.data?.models || [];
    try {
        await Promise.all([loadRoutable("", { limit: BACKLOG_LIMIT }), loadAgents(), loadRegistry(), loadRuns(), loadSpend()]);
    } catch (e) {
        error.value = reasonOf(e, "Ai.load_failed");
    } finally {
        loading.value = false;
    }
});
</script>

<style>
@import "./style.css";
@import "./parity.css";
@import "./landing.css";

.ask-toolbar__toggle { flex: none; justify-content: center; min-width: 32px; padding: 0 var(--sp-2); margin-left: calc(-1 * var(--sp-1)); }
.ask-toolbar__toggle.is-on, .ask-toolbar__toggle.is-on:hover:not(:disabled) { background: var(--brand-tint); color: var(--brand); }
.ask-layout { flex: 1; min-height: 0; display: flex; overflow-x: clip; }
/* The sidebar slides in from the left edge and the chat makes room as it comes; clip, not hidden, so the docked composer stays sticky. */
.ask-side-slide-enter-active, .ask-side-slide-leave-active { transition: margin-left .22s ease, opacity .22s ease; }
.ask-side-slide-enter-from, .ask-side-slide-leave-to { margin-left: calc(-1 * var(--ask-side-w, 260px)); opacity: 0; }
.ask-layout > .ask-body { flex: 1; min-width: 0; }
.ask-body { justify-content: flex-start; align-items: center; }
.ask-body > .land__col { flex: 1 0 auto; }
.ask-dock { display: flex; flex-direction: column; gap: var(--sp-3); }
.ask-body--chat { padding-bottom: 0; }
.ask-body--chat .ask-dock { position: sticky; bottom: 0; z-index: 5; margin-top: auto; padding-bottom: var(--sp-4); background: var(--canvas); }
.ask-body--chat .land__input { min-height: 44px; }
.ask-body--chat .ask-composer .ask-menu { top: auto; bottom: calc(100% + var(--sp-2)); }
@media (max-width: 767px) {
    .ah-toolbar.ask-toolbar { position: sticky; top: 0; z-index: 8; flex-wrap: nowrap; height: auto; padding: var(--sp-2) var(--sp-4); gap: var(--sp-2); }
    .ask-toolbar .ask-toolbar__label { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
    .ask-toolbar .ah-btn--sm { justify-content: center; min-width: 36px; padding: 0 var(--sp-2); }
    .ask-layout > .ask-side { position: fixed; top: var(--ask-side-top, 0); bottom: 0; left: 0; z-index: 30; width: min(var(--ask-side-w, 300px), 85vw); box-shadow: var(--shadow-pop); }
    .ask-side-slide-enter-active, .ask-side-slide-leave-active { transition: transform .22s ease, opacity .22s ease; }
    .ask-side-slide-enter-from, .ask-side-slide-leave-to { margin-left: 0; transform: translateX(-100%); }
    .ask-body .land__hero { padding-top: var(--sp-2); gap: var(--sp-2); }
    .ask-body .land__glyph { width: 30px; height: 30px; }
    .ask-body .land__sub { display: none; }
    .ask-body--chat .land__note { display: none; }
    .ask-body--chat .ask-dock { padding-bottom: var(--sp-2); }
    .parity-page__body.ask-body { overflow: visible; padding-left: var(--sp-4); padding-right: var(--sp-4); }
}
@media (pointer: coarse) {
    .ask-toolbar .ah-btn--sm, .ask-toolbar .ah-tab { min-height: 40px; }
}
@media (prefers-reduced-motion: reduce) {
    .ask-side-slide-enter-active, .ask-side-slide-leave-active { transition: none; }
}
</style>
