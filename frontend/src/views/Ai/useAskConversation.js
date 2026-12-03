import { getCurrentInstance, onBeforeUnmount, ref, watch } from "vue";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import { streamAsk } from "./askStream";
import { messageKey } from "./askWhy";
import { sendProposalDecision } from "@/composable/agentProposals";

const CODE_KEYS = Object.freeze({ thread_not_found: "Ask.error_thread_not_found" });

const PLAN_KEYS = Object.freeze({
    ai_off: "Ask.plan_ai_off",
    no_key: "Ask.plan_needs_key",
    unpriced: "Ask.plan_unpriced",
    nothing_planned: "Ask.plan_nothing",
    too_long: "Ask.plan_too_long",
    project_not_found: "Ask.plan_project_not_found",
    plan_failed: "Ask.plan_failed"
});

const STEP_KEYS = Object.freeze({
    "task.create": "Ask.plan_step_task",
    "fields.create": "Ask.plan_step_fields",
    "view.create": "Ask.plan_step_view",
    "automation.create": "Ask.plan_step_automation"
});

const REASON_KEYS = Object.freeze({
    other_project: "Ask.plan_reason_other_project",
    no_project: "Ask.plan_reason_no_project",
    not_allowed: "Ask.plan_reason_not_allowed",
    not_found: "Ask.plan_reason_not_found",
    incomplete: "Ask.plan_reason_incomplete",
    refused: "Ask.plan_reason_refused"
});

const storedTurn = (turn) => {
    const cited = Array.isArray(turn.cited) ? turn.cited : [];
    return {
        key: turn.turnId,
        turnId: turn.turnId,
        question: turn.question,
        answer: turn.answer || "",
        mode: turn.mode || "ask",
        usage: { model: turn.model || "" },
        cited,
        sources: cited.filter((source) => source.available !== false),
        connectors: Array.isArray(turn.proposals) && turn.proposals.length ? { proposals: turn.proposals.map((proposalId) => ({ proposalId })), notes: [], blocked: [] } : null,
        status: "done",
        error: ""
    };
};

/* Leaving Ask unmounts the page, so the open conversation is kept here, per person and workspace, for the way back.
 * A reload loses this map, so the open chat's id is also kept for the browser tab and the chat is read back from the server. */
const kept = new Map();

const timeOf = (value) => (value ? Date.parse(value) || 0 : 0);
// The server's order: pinned first, the latest pin on top, then the latest question.
const listOrder = (a, b) => (timeOf(b.pinnedAt) - timeOf(a.pinnedAt)) || (timeOf(b.lastTurnAt) - timeOf(a.lastTurnAt));
const OPEN_KEY = "ask.openThread:";
const tabStore = () => (typeof window !== "undefined" ? window.sessionStorage : null);
const rememberOpen = (keepAs, id) => {
    try {
        if (id) tabStore()?.setItem(OPEN_KEY + keepAs, id);
        else tabStore()?.removeItem(OPEN_KEY + keepAs);
    } catch {
        /* storage refused: a reload starts a new chat, as before */
    }
};
const openInTab = (keepAs) => {
    try {
        return tabStore()?.getItem(OPEN_KEY + keepAs) || "";
    } catch {
        return "";
    }
};
export const forgetKeptConversations = () => {
    kept.clear();
    try {
        const store = tabStore();
        Object.keys(store || {}).filter((key) => key.startsWith(OPEN_KEY)).forEach((key) => store.removeItem(key));
    } catch {
        /* nothing kept */
    }
};

/* One Ask conversation and the asker's saved threads. `announcement` is what the polite live region says:
 * set once a turn settles, never per token. */
export function useAskConversation({ t, keepAs = "" }) {
    const restored = keepAs ? kept.get(keepAs) : null;
    const turns = ref(restored ? restored.turns : []);
    const threadId = ref(restored ? restored.threadId : "");
    const threads = ref([]);
    const threadsLoading = ref(false);
    const streaming = ref(false);
    const announcement = ref("");
    let controller = null;
    let seq = restored ? restored.seq : 0;
    if (keepAs && getCurrentInstance()) onBeforeUnmount(() => kept.set(keepAs, { turns: turns.value, threadId: threadId.value, seq }));
    if (keepAs) watch(threadId, (id) => rememberOpen(keepAs, id));

    const coded = (code, sentence) => {
        const key = CODE_KEYS[code] || messageKey(code);
        return key ? t(key) : sentence || "";
    };

    // A name can arrive while the list is still loading from before it was saved, so it is laid over every load.
    const named = new Map();
    const withNames = (list) => list.map((thread) => (named.has(thread.id) ? { ...thread, title: named.get(thread.id) } : thread));
    const nameThread = ({ threadId: id, title }) => {
        if (!id || !title) return;
        named.set(id, title);
        threads.value = withNames(threads.value);
    };

    const loadThreads = async () => {
        threadsLoading.value = true;
        try {
            const res = await apiRequest("get", env.AI_ASK_THREADS);
            if (res?.data?.status) threads.value = withNames(res.data.data?.threads || []);
        } catch {
            /* the list is a convenience; the conversation works without it */
        } finally {
            threadsLoading.value = false;
        }
    };

    const settle = (live, result) => {
        const payload = result.payload || {};
        if (result.kind === "done") {
            Object.assign(live, {
                status: "done",
                answer: payload.answer || "",
                cited: payload.cited || [],
                sources: payload.sources || [],
                scope: payload.scope,
                mode: payload.mode,
                usage: payload.usage,
                turnId: payload.turnId || "",
                shareToken: payload.shareToken || "",
                connectors: payload.connectors || null
            });
            if (payload.threadId && payload.threadId !== threadId.value) {
                threadId.value = payload.threadId;
                loadThreads();
            }
            return t("Ask.answer_ready");
        }
        if (result.kind === "error") {
            live.status = "error";
            live.error = coded(payload.code, payload.statusText) || t("Ask.stream_failed");
            return live.error;
        }
        if (!payload.status) {
            live.status = "error";
            live.error = coded(payload.code, payload.statusText) || t("Parity.ask_failed");
            return live.error;
        }
        const data = payload.data || {};
        live.sources = data.sources || [];
        live.connectors = data.connectors || null;
        // A chat saved for a waiting card or a Blocked tool is kept, so the next question stays in it.
        if (data.threadId && data.threadId !== threadId.value) {
            threadId.value = data.threadId;
            loadThreads();
        }
        if (data.title) nameThread({ threadId: data.threadId, title: data.title });
        if (data.configured === false) {
            live.status = "unconfigured";
            live.error = t("AiLanding.no_model_note");
        } else {
            live.status = "empty";
            live.error = coded(data.emptyCode, data.empty);
        }
        return live.error;
    };

    const send = async ({ question, mode = "ask", projectId = "", skill = "", context = [], mentions = [] }) => {
        const asked = String(question || "").trim();
        if (!asked || streaming.value) return false;
        seq += 1;
        const about = (Array.isArray(mentions) ? mentions : []).map(({ kind, id, title }) => ({ kind, id, title }));
        turns.value.push({ key: `local-${seq}`, question: asked, answer: "", mode, cited: [], sources: [], mentions: about, status: "streaming", error: "" });
        const live = turns.value[turns.value.length - 1];
        live.request = { question: asked, mode, projectId, skill, context: Array.isArray(context) ? context : [], mentions: about };
        const body = { question: asked, mode };
        if (projectId) body.projectId = projectId;
        if (threadId.value) body.threadId = threadId.value;
        if (skill) body.skill = skill;
        if (Array.isArray(context) && context.length) body.context = context;
        announcement.value = "";
        streaming.value = true;
        controller = new AbortController();
        try {
            const result = await streamAsk({ body, signal: controller.signal, onToken: (text) => { live.answer += text; }, onTitle: nameThread });
            announcement.value = settle(live, result);
        } catch (error) {
            if (error && error.name === "AbortError") {
                live.status = "stopped";
                announcement.value = t("Ask.answer_stopped");
            } else {
                live.status = "error";
                live.error = t("Ask.stream_failed");
                announcement.value = live.error;
            }
        } finally {
            streaming.value = false;
            controller = null;
        }
        return true;
    };

    /* The chosen app goes with the same question as its only app chip, so the server offers that app alone. */
    const chooseApp = (turn, app) => {
        if (!turn || !turn.request || !app || !app.provider || turn.chosen || streaming.value) return Promise.resolve(false);
        turn.chosen = app.provider;
        const { context, mentions, ...asked } = turn.request;
        const chip = { kind: "connector", id: app.provider };
        return send({
            ...asked,
            context: [...context.filter((item) => item.kind !== "connector"), chip],
            mentions: [...mentions.filter((item) => item.kind !== "connector"), { ...chip, title: app.name }]
        });
    };

    /* The server names a step by its tool and says why by a code; the model's own notes come in the sentence's language. */
    const notPlanned = (list) => (Array.isArray(list) ? list : []).map((item) => ({
        text: item.step ? t(STEP_KEYS[item.step] || "Ask.plan_step_other") : String(item.text || ""),
        reason: item.code ? t(REASON_KEYS[item.code] || REASON_KEYS.refused) : String(item.reason || "")
    }));

    /* A sentence planned with the server's model. It comes back as a proposal the person approves or declines; nothing is made before. */
    const plan = async ({ sentence, projectId = "" }) => {
        const asked = String(sentence || "").trim();
        if (!asked || streaming.value) return false;
        seq += 1;
        turns.value.push({ key: `local-${seq}`, question: asked, answer: "", mode: "plan", cited: [], sources: [], cannot: [], status: "planning", error: "" });
        const live = turns.value[turns.value.length - 1];
        streaming.value = true;
        announcement.value = "";
        try {
            const res = await apiRequest("post", env.AI_ASK_PLAN, { sentence: asked, ...(projectId ? { projectId } : {}) });
            const body = res?.data || {};
            const data = body.data || {};
            const code = data.code || body.code;
            if (body.status && data.planned) {
                Object.assign(live, {
                    status: "planned",
                    plan: { proposalId: data.proposalId, summary: data.summary || "", changes: data.changes || [], cannot: notPlanned(data.cannot), decision: "pending", busy: false, error: "" }
                });
                announcement.value = t("Ask.plan_ready");
            } else {
                Object.assign(live, {
                    status: body.status ? "plan_none" : "plan_error",
                    error: PLAN_KEYS[code] ? t(PLAN_KEYS[code]) : body.statusText || t("Ask.plan_failed"),
                    needsAi: code === "no_key",
                    cannot: notPlanned(data.cannot)
                });
                announcement.value = live.error;
            }
        } catch {
            Object.assign(live, { status: "plan_error", error: t("Ask.plan_failed") });
            announcement.value = live.error;
        } finally {
            streaming.value = false;
        }
        return true;
    };

    const decidePlan = async (turn, verb) => {
        const planned = turn && turn.plan;
        if (!planned || planned.busy || planned.decision !== "pending") return;
        planned.busy = true;
        planned.error = "";
        try {
            const res = await sendProposalDecision(planned.proposalId, verb);
            if (res?.data?.status) planned.decision = verb === "approve" ? "approved" : "declined";
            else planned.error = res?.data?.statusText || res?.data?.message || t("Ask.plan_decide_failed");
        } catch {
            planned.error = t("Ask.plan_decide_failed");
        } finally {
            planned.busy = false;
        }
    };

    /* An answer the command palette already fetched from /ask. It belongs to no thread, so a follow-up starts one. */
    const seed = (question, answer) => {
        const asked = String(question || "").trim();
        if (!asked || !answer) return;
        seq += 1;
        const turn = { key: `local-${seq}`, question: asked, answer: "", mode: answer.mode || "ask", cited: [], sources: [], status: "streaming", error: "" };
        settle(turn, answer.answer
            ? { kind: "done", payload: { ...answer, threadId: "" } }
            : { kind: "json", payload: { status: true, data: answer } });
        turns.value = [turn];
        threadId.value = "";
    };

    const stop = () => {
        if (controller) controller.abort();
    };

    const newQuestion = () => {
        stop();
        turns.value = [];
        threadId.value = "";
        announcement.value = "";
    };

    const openThread = async (id) => {
        stop();
        try {
            const res = await apiRequest("get", `${env.AI_ASK_THREADS}/${encodeURIComponent(id)}`);
            if (!res?.data?.status) return coded(res?.data?.code, res?.data?.statusText) || t("Ask.thread_load_failed");
            const thread = res.data.data || {};
            turns.value = (thread.turns || []).map(storedTurn);
            threadId.value = String(thread.id || id);
            announcement.value = "";
            return "";
        } catch {
            return t("Ask.thread_load_failed");
        }
    };

    const removeThread = async (id) => {
        try {
            const res = await apiRequest("delete", `${env.AI_ASK_THREADS}/${encodeURIComponent(id)}`);
            if (!res?.data?.status) return coded(res?.data?.code, res?.data?.statusText) || t("Ask.thread_delete_failed");
            threads.value = threads.value.filter((thread) => thread.id !== id);
            if (threadId.value === id) newQuestion();
            return "";
        } catch {
            return t("Ask.thread_delete_failed");
        }
    };

    const changeThread = async (id, change, failed) => {
        try {
            const res = await apiRequest("put", `${env.AI_ASK_THREADS}/${encodeURIComponent(id)}`, change);
            if (!res?.data?.status) return coded(res?.data?.code, res?.data?.statusText) || t(failed);
            const saved = res.data.data || {};
            if (saved.title) named.set(id, saved.title);
            threads.value = threads.value
                .map((thread) => (thread.id === id ? { ...thread, ...saved, id } : thread))
                .sort(listOrder);
            return "";
        } catch {
            return t(failed);
        }
    };

    const renameThread = (id, title) => changeThread(id, { title }, "Ask.thread_rename_failed");
    const pinThread = (id, pinned) => changeThread(id, { pinned }, "Ask.thread_pin_failed");

    // After a reload the chat this tab had open is read back, so its answers and approval cards are there again.
    const resumeOpen = async () => {
        const id = keepAs && !turns.value.length && !threadId.value ? openInTab(keepAs) : "";
        if (!id) return;
        if (await openThread(id)) rememberOpen(keepAs, "");
    };

    return { turns, threadId, threads, threadsLoading, streaming, announcement, send, chooseApp, plan, decidePlan, seed, stop, newQuestion, loadThreads, openThread, removeThread, renameThread, pinThread, resumeOpen };
}
