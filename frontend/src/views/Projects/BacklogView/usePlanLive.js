import { onBeforeUnmount, onMounted, watch } from "vue";
import { useStore } from "vuex";
import { LIST_CHANGED_EVENT } from "../liveLists";

export const REFRESH_MS = 800;
const TASK_EVENTS = ["taskInsert", "taskUpdate", "taskDelete", "taskReplace"];
const ROOM = "project_sprint_";

/* Follows what other people change in the sections on the screen, and calls `refresh(ids)` for the ones it touched, at most
 * once every REFRESH_MS and never while `busy()`. A move is told twice, first as a task gone from its old list, so nothing
 * is changed from an event itself: the sections are read again once both have come. */
export function usePlanLive({ projectId, sectionIds, holding, busy, refresh }) {
    const store = useStore();
    const joined = new Set();
    let socket = null;
    let timer = null;
    let stale = new Set();
    let everything = false;

    const roomOf = (sectionId) => `${ROOM}${projectId()}_${sectionId}**${socket.id}`;

    async function run() {
        timer = null;
        if (busy() || document.hidden) return;
        const ids = everything ? sectionIds() : [...stale];
        if (!ids.length) return;
        stale = new Set();
        everything = false;
        await refresh(ids);
    }

    const schedule = () => { if (!timer) timer = setTimeout(run, REFRESH_MS); };

    function markStale(ids) {
        ids.filter(Boolean).forEach((id) => stale.add(String(id)));
        schedule();
    }

    function onEvent(event, payload) {
        if (event === LIST_CHANGED_EVENT) {
            if (String(payload?.projectId || "") === projectId()) markStale([payload.sprintId]);
            return;
        }
        if (!TASK_EVENTS.includes(event)) return;
        const task = payload?.fullDocument || payload?.documentKey;
        const shown = new Set(sectionIds());
        const touched = [String(task?.sprintId || ""), holding(String(task?._id || ""))?._id].filter((id) => shown.has(id));
        if (touched.length) markStale(touched);
    }

    function join() {
        if (!socket) return;
        const wanted = new Set(sectionIds());
        [...joined].filter((id) => !wanted.has(id)).forEach((id) => {
            socket.emit("leaveProjectSprintForTask", roomOf(id));
            joined.delete(id);
        });
        wanted.forEach((sprintId) => {
            if (joined.has(sprintId)) return;
            joined.add(sprintId);
            socket.emit("joinProjectSprintForTask", { projectId: projectId(), sprintId, socketId: socket.id });
        });
    }

    /* The List or Board opened before this tab still listens for its own list, and would take every task of these rooms for one of its rows. */
    function takeOver() {
        const live = socket;
        live.emit("getRoomList", live.id, (rooms) => {
            if (live !== socket) return;
            (rooms || []).filter((room) => room.startsWith(ROOM) && room.includes(live.id)).forEach((room) => live.emit("leaveProjectSprintForTask", room));
            TASK_EVENTS.forEach((event) => live.off(event));
            joined.clear();
            join();
        });
    }

    function follow(next) {
        if (socket) {
            socket.offAny?.(onEvent);
            [...joined].forEach((id) => socket.emit("leaveProjectSprintForTask", roomOf(id)));
        }
        joined.clear();
        socket = next && typeof next.onAny === "function" ? next : null;
        if (!socket) return;
        socket.onAny(onEvent);
        takeOver();
    }

    watch(() => store.getters["settings/getSocketInstance"], (next, before) => {
        follow(next);
        if (before) refreshAll();
    }, { immediate: true });
    watch(sectionIds, join);
    watch(busy, (now) => { if (!now && (stale.size || everything)) schedule(); });

    function refreshAll() {
        everything = true;
        schedule();
    }

    const onVisible = () => { if (!document.hidden) refreshAll(); };
    onMounted(() => document.addEventListener("visibilitychange", onVisible));
    onBeforeUnmount(() => {
        document.removeEventListener("visibilitychange", onVisible);
        clearTimeout(timer);
        follow(null);
    });

    return { markStale };
}
