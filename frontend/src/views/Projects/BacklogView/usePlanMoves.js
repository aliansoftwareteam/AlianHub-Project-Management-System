import { computed, nextTick, ref } from "vue";
import * as env from "@/config/env";
import { holdOwnBulkLeave } from "@/utils/taskUpdateMarker";
import { dismissUndoToast, showUndoToast } from "@/composable/useUndoToast";
import { placedSprint } from "../composables/taskPlacement";
import { bulkReport } from "../ListView/bulkPlacement";
import { PLANNING, planRequest } from "./planRequests";
import { isRunning, isShownIn, isSprintSection, placeAmong, placesBack, shiftTotals } from "./planMath";

/* Moves and orders tasks on the planning screen. A change is on the screen before the server answers; what the server
 * refuses goes back, with the reason. `nameOf(section)` is what the screen calls a section. */
export function usePlanMoves({ board, dragging, project, mayRank, userData, nameOf, t, toast }) {
    const pending = ref(0);
    let queue = Promise.resolve();
    const said = ref("");
    const busy = computed(() => pending.value > 0);

    const sectionOf = (id) => board.shown.value.find((section) => section._id === id);
    const holding = (taskId) => board.shown.value.find((section) => board.pageOf(section._id).items.some((task) => task._id === taskId));

    const say = async (message) => {
        said.value = "";
        await nextTick();
        said.value = message;
    };

    const complain = (message) => {
        const text = message || t("Backlog.move_failed");
        toast.error(text, { position: "top-right" });
        say(text);
    };

    const folderNameOf = (folderId) => {
        const folder = (project().sprintsfolders || {})[folderId];
        return folder?.name || folder?.folderName || "";
    };

    async function sendMove(taskIds, section, { _id, ProjectName, ProjectCode }) {
        const answered = holdOwnBulkLeave("bulkMove", taskIds);
        const result = await planRequest("post", env.V2_TASKS_BULK, {
            action: "bulkMove",
            taskIds,
            userData: userData(),
            sprintObj: placedSprint({ id: section._id, name: section.name, folderId: section.folderId, folderName: folderNameOf(section.folderId) }),
            projectData: { id: _id, ProjectName, ProjectCode },
        });
        answered();
        return result;
    }

    const sendRank = (sprintId, taskIds, anchor) => planRequest("post", `${PLANNING}/rank`, { sprintId, taskIds, ...anchor });
    const sendPlaces = (sprintId, tasks) => {
        const places = tasks.filter((task) => task.planIndex !== null).map(({ _id, planIndex }) => ({ _id, planIndex }));
        return places.length && planRequest("post", `${PLANNING}/rank`, { sprintId, places });
    };

    function show(tasks, from, to, anchor) {
        const ids = new Set(tasks.map((task) => task._id));
        from.filter((section) => section._id !== to._id).forEach((section) => {
            const page = board.pageOf(section._id);
            const leaving = page.items.filter((task) => ids.has(task._id));
            board.setTotals(section._id, shiftTotals(section, tasks.filter((task) => task.sprintId === section._id), -1));
            Object.assign(page, { items: page.items.filter((task) => !ids.has(task._id)), total: page.total - leaving.length });
        });
        const page = board.pageOf(to._id);
        const coming = tasks.filter((task) => task.sprintId !== to._id);
        const visible = tasks.filter((task) => isShownIn(to, task)).map((task) => ({ ...task, sprintId: to._id }));
        board.setTotals(to._id, shiftTotals(sectionOf(to._id), coming, 1));
        Object.assign(page, { items: placeAmong(page.items, visible, anchor), total: page.total + coming.filter((task) => isShownIn(to, task)).length });
    }

    const snapshotOf = (sections) => sections.map((section) => ({
        id: section._id, section, totals: section.totals, page: { ...board.pageOf(section._id) }, filtered: board.filteredIn(section._id),
    }));
    /* A later change stands on this one, and a row in the hand cannot be redrawn: then the sections are only read again. */
    const putBack = (snapshot) => {
        if (pending.value > 1 || dragging.value) return;
        snapshot.forEach(({ id, totals, page }) => {
            if (!sectionOf(id)) return;
            board.setTotals(id, totals);
            Object.assign(board.pageOf(id), { items: page.items, total: page.total });
        });
    };

    /* One change at a time reaches the server, in the order they were made. */
    async function held(sections, work) {
        pending.value += 1;
        const interrupted = board.interrupt();
        const turn = queue.then(work);
        queue = turn.catch(() => {});
        try {
            await turn;
        } finally {
            pending.value -= 1;
            board.markStale([...sections.map((section) => section._id), ...interrupted]);
        }
    }

    async function undo(moved, snapshot, to, hidden, from) {
        const left = (tasks) => tasks.filter((task) => moved.has(task._id));
        const bySource = snapshot.filter(({ id }) => id !== to._id).map(({ id, section, page, filtered }) => {
            const unseen = left(hidden.filter((task) => task.sprintId === id));
            return { section, page, filtered, seen: left(page.items), unseen };
        }).filter(({ seen, unseen }) => seen.length || unseen.length);
        await held([to, ...bySource.map(({ section }) => section)], async () => {
            for (const { section, page, filtered, seen, unseen } of bySource) {
                const taskIds = [...seen, ...unseen].map((task) => task._id);
                const back = await sendMove(taskIds, section, from);
                if (!back.ok || bulkReport(back.data, t)) {
                    complain(back.message || t("Backlog.undo_failed"));
                    return;
                }
                if (!mayRank()) continue;
                /* A search leaves out the neighbours, so what it showed goes back by its number. */
                if (!filtered) for (const { taskIds: run, ...anchor } of placesBack(page.items, taskIds, page)) await sendRank(section._id, run, anchor);
                await sendPlaces(section._id, filtered ? [...seen, ...unseen] : unseen);
            }
            say(t("Backlog.undone"));
        });
    }

    /* `anchor` is { beforeId } or { afterId }; without one the tasks go last. `hidden` are the tasks among `taskIds` that no
     * section shows now, because of a search. */
    async function move(taskIds, toId, anchor = {}, hidden = []) {
        const to = sectionOf(toId);
        const from = [...new Set([...taskIds.map(holding), ...hidden.map((task) => sectionOf(task.sprintId))].filter(Boolean))];
        const tasks = [...from.flatMap((section) => board.pageOf(section._id).items), ...hidden].filter((task) => taskIds.includes(task._id) && !task.archived);
        if (!to || !tasks.length) return;
        const crossing = tasks.filter((task) => task.sprintId !== toId).map((task) => task._id);
        const touched = [...new Set([...from, to])];
        const at = project();
        /* Until the server answers, an offer still on the screen would undo the change before this one. */
        dismissUndoToast();
        const snapshot = snapshotOf(touched);
        show(tasks, from, to, anchor);

        await held(touched, async () => {
            let landed = tasks.map((task) => task._id);
            if (crossing.length) {
                const result = await sendMove(crossing, to, at);
                const moved = new Set(result.ok ? result.data.updated : []);
                const report = result.ok ? bulkReport(result.data, t) : result.message || t("Backlog.move_failed");
                landed = landed.filter((id) => moved.has(id) || !crossing.includes(id));
                const gone = crossing.filter((id) => moved.has(id));
                if (!gone.length) putBack(snapshot);
                if (report) complain(report);
                if (gone.length) announceMove(gone, to, () => undo(new Set(gone), snapshot, to, hidden, at), { quiet: Boolean(report) });
            }
            if (!landed.length || !mayRank()) return;
            const ranked = await sendRank(toId, landed, anchor);
            if (ranked.ok) return;
            if (!crossing.length) putBack(snapshot);
            complain(ranked.message);
        });
    }

    /* Tasks of a completed sprint, which takes none back: there is no Undo to offer. */
    async function bringBack(taskIds, to) {
        await held([to], async () => {
            const result = await sendMove(taskIds, to, project());
            const moved = result.ok ? result.data.updated.length : 0;
            const report = result.ok ? bulkReport(result.data, t) : result.message || t("Backlog.move_failed");
            if (report) complain(report);
            if (!moved || report) return;
            const message = t("Backlog.moved", { count: moved, name: nameOf(to) }, moved);
            toast.success(message, { position: "top-right" });
            say(message);
        });
    }

    function announceMove(ids, to, undoIt, { quiet }) {
        const message = [
            t("Backlog.moved", { count: ids.length, name: nameOf(to) }, ids.length),
            ...(isSprintSection(to) && isRunning(to) ? [t("Backlog.added_after_start")] : []),
        ].join(" ");
        showUndoToast({ message, undo: undoIt, wrap: true });
        if (!quiet) say(message);
    }

    return { move, bringBack, busy, said, say, holding, folderNameOf };
}
