import { apiRequest } from "@/services";

const answered = (response) => {
    if (response?.data?.status !== true) throw new Error(response?.data?.statusText || "");
    return response.data.data;
};

/* `epicId` null takes the task out of its epic. */
export const assignTaskToEpic = (taskId, epicId) => apiRequest("post", "/api/v2/epics/assign", { taskId: String(taskId), epicId: epicId || null }).then(answered);

export const assignTasksToEpic = (taskIds, epicId) => apiRequest("post", "/api/v2/epics/assign-many", { taskIds: taskIds.map(String), epicId: epicId || null }).then(answered);

/* A refusal names its reason in statusText; a failed request carries it on the response. */
export const assignRefusal = (error) => error?.response?.data?.statusText || error?.message || "";
