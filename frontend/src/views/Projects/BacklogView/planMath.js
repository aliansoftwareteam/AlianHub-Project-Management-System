export const isSprintSection = (section) => section?.state !== "none";
export const isRunning = (section) => section?.state === "active" || section?.state === "overdue";

const isFinished = (task) => task.statusType === "close";

/* The backlog, or a plain list in its place, shows and counts only the work still to be planned. */
export const isShownIn = (section, task) => isSprintSection(section) || (!isFinished(task) && !task.archived);

/* The totals of a section once `tasks` came in (by = 1) or left (by = -1): the rules of Modules/Sprints/helpers/planningRules.js. */
export function shiftTotals(section, tasks, by) {
    const totals = { ...section.totals };
    tasks.forEach((task) => {
        const points = Number(task.points) || 0;
        if (isFinished(task) && (isSprintSection(section) || !task.archived)) {
            totals.done += by;
            totals.donePoints += by * points;
        }
        if (!isShownIn(section, task)) return;
        totals.tasks += by;
        totals.points += by * points;
        totals.minutes += by * (Number(task.totalEstimatedTime) || 0);
        if (task.points === null || task.points === undefined) totals.withoutPoints += by;
    });
    return totals;
}

/* Where a drop at `index` puts `movingIds` among `items`, as the server is told: beside a row that stays, or last. */
export function anchorAt(items, movingIds, index, { hasMore = false } = {}) {
    const moving = new Set(movingIds);
    const next = items.slice(index).find((task) => !moving.has(task._id));
    if (next) return { beforeId: next._id };
    const previous = items.filter((task) => !moving.has(task._id)).at(-1);
    return hasMore && previous ? { afterId: previous._id } : {};
}

export function placeAmong(items, moved, { beforeId = "", afterId = "" } = {}) {
    const moving = new Set(moved.map((task) => task._id));
    const others = items.filter((task) => !moving.has(task._id));
    const before = beforeId ? others.findIndex((task) => task._id === beforeId) : -1;
    const after = afterId ? others.findIndex((task) => task._id === afterId) : -1;
    const at = before !== -1 ? before : after !== -1 ? after + 1 : others.length;
    return [...others.slice(0, at), ...moved, ...others.slice(at)];
}

/* What puts moved rows back where they were in `items`: each unbroken run of them, the last one first, before the row
 * that followed it. A row that had no place of its own finds its old one without being told. */
export function placesBack(items, movedIds, { hasMore = false } = {}) {
    const moved = new Set(movedIds);
    const runs = [];
    items.forEach((task, index) => {
        if (!moved.has(task._id) || task.planIndex === null) return;
        const last = runs.at(-1);
        if (last && last.start + last.taskIds.length === index) last.taskIds.push(task._id);
        else runs.push({ start: index, taskIds: [task._id] });
    });
    return runs.reverse().map(({ start, taskIds }) => {
        const next = items[start + taskIds.length];
        const previous = items[start - 1];
        if (next) return { taskIds, beforeId: next._id };
        return hasMore && previous ? { taskIds, afterId: previous._id } : { taskIds };
    });
}
