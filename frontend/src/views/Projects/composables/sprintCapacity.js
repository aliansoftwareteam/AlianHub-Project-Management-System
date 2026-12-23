import { onBeforeUnmount, watch } from "vue";
import { apiRequest } from "@/services";
import { formatMinutes } from "@/composable/useResourceWorkload";

export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "";

export async function readCapacity(sprintId) {
    const query = new URLSearchParams({ sprintId, timeZone: browserZone() });
    const { data: answer } = await apiRequest("get", `/api/v2/sprints/capacity?${query}`);
    if (!answer?.status || !answer.data) throw new Error(answer?.statusText || "");
    return answer.data;
}

const REREAD_DELAY_MS = 600;

/* Reads again shortly after the sprint or its tasks change, whoever changed them. */
export function rereadOnChange({ sprint, tasks }, read) {
    let timer = null;
    const soon = () => {
        clearTimeout(timer);
        timer = setTimeout(read, REREAD_DELAY_MS);
    };
    watch(() => {
        const { startDate, endDate, capacity, updatedAt } = sprint() || {};
        return [startDate, endDate, capacity, updatedAt];
    }, soon, { deep: true });
    watch(tasks, soon, { deep: true });
    onBeforeUnmount(() => clearTimeout(timer));
}

/* The figures the header speaks for: the team's, or the caller's own when that is all they may read. */
export const headlineOf = (capacity) => capacity?.team || (capacity?.scope === "self" && capacity.people?.[0]) || null;

export const loadLabel = (t, row) => t("Scrum.capacity_load", { assigned: formatMinutes(row.assignedMinutes), available: formatMinutes(row.availableMinutes) });

/* A team that fits as a whole can still hold someone who has too much. */
export function resultLabel(t, row) {
    if (row.overMinutes > 0) return t("Scrum.capacity_over", { hours: formatMinutes(row.overMinutes) });
    if (row.peopleOver > 0) return t("Scrum.capacity_people_over", { count: row.peopleOver }, row.peopleOver);
    return t("Scrum.capacity_free", { hours: formatMinutes(row.availableMinutes - row.assignedMinutes) });
}

export const isOver = (row) => row.overMinutes > 0 || row.peopleOver > 0;

/* What the sprint report says of the capacity kept when the sprint started; nothing for one started before it was kept. */
export function startedWithLabel(t, capacity) {
    if (!capacity) return "";
    const figures = { assigned: formatMinutes(capacity.assignedMinutes), available: formatMinutes(capacity.availableMinutes), count: capacity.peopleOver };
    return capacity.peopleOver > 0 ? t("Scrum.report_capacity_over", figures, capacity.peopleOver) : t("Scrum.report_capacity", figures);
}
