import { apiRequest } from "@/services";
import * as env from "@/config/env";
import { sprintChanged } from "../sprintActions";
import { planRequest } from "./planRequests";

/* Makes the list, then turns it into a sprint. { ok: true, sprint } when both worked; `list` is there when only the first
 * did, for its settings to be opened; `limit` says the plan allows no more lists. */
export async function createSprint(store, { companyId, projectId, name, goal, startDate, endDate }) {
    let list;
    try {
        const { data: answer } = await apiRequest("post", env.SPRINT, { companyId, projectId, sprintName: name, folder: null, type: "addSprint" });
        if (!answer?.status || !answer.data) return { ok: false, limit: Boolean(answer?.isUpgrade), message: answer?.statusText || "" };
        list = { ...answer.data, id: answer.data._id };
    } catch (error) {
        return { ok: false, message: error?.response?.data?.statusText || "" };
    }
    store.commit("projectData/mutateSprints", { op: "added", data: list });
    const made = await planRequest("post", "/api/v2/sprints/scrum", { sprintId: list._id, isScrum: true, goal, startDate, endDate });
    if (!made.ok) return { ok: false, list, message: made.message };
    sprintChanged(store, made.data);
    return { ok: true, sprint: made.data };
}
