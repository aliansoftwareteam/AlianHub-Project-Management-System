import { apiRequest } from "@/services";
import { typedSearchText } from "@/utils/searchText";

export const PLANNING = "/api/v2/sprints/planning";
export const NO_FILTERS = Object.freeze({ search: "", assignee: "", epic: "", priority: "", type: "" });

export const isFiltered = (filters) => Object.keys(NO_FILTERS).some((key) => String(filters[key] ?? "").trim() !== "");

export function tasksPath(sprintId, { skip = 0, filters = NO_FILTERS } = {}) {
    const query = new URLSearchParams({ sprintId });
    if (skip) query.set("skip", String(skip));
    Object.keys(NO_FILTERS).forEach((key) => {
        const value = typedSearchText(filters[key]).trim();
        if (value) query.set(key, value);
    });
    return `${PLANNING}/tasks?${query}`;
}

const refusalOf = (error) => error?.response?.data?.statusText || "";

/* { ok, data } or { ok: false, message }; `message` is empty when the server gave no reason. */
export async function planRequest(method, path, body) {
    try {
        const { data: answer } = await apiRequest(method, path, body);
        return answer?.status ? { ok: true, data: answer.data } : { ok: false, message: answer?.statusText || "" };
    } catch (error) {
        return { ok: false, message: refusalOf(error) };
    }
}
