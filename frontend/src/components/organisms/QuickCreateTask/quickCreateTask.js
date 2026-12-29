import { isCompletedSprint } from "@/views/Projects/composables/taskDepth";
import { reactive } from "vue";
import { folderPathLabel, isLiveFolder } from "@/utils/folderTree";
import { peopleOptions } from "@/plugins/customFieldView/fieldTypes/people";

const LAST_PROJECT_KEY = "ah.quickCreate.lastProject";
const DRAFT_KEY = "ah.quickCreate.draft";
const MODE_KEY = "ah.quickCreate.mode";

export const MODE_TASK = "task";
export const MODE_EPIC = "epic";
export const EPIC_NAME_MAX = 120;

export const quickCreate = reactive({ open: false, projectId: "", sprintId: "", name: "", epicId: "" });

export function openQuickCreate({ projectId = "", sprintId = "", name = "", epicId = "" } = {}) {
    quickCreate.projectId = projectId ? String(projectId) : "";
    quickCreate.sprintId = sprintId ? String(sprintId) : "";
    quickCreate.name = name ? String(name) : "";
    quickCreate.epicId = epicId ? String(epicId) : "";
    quickCreate.open = true;
}

export function closeQuickCreate() {
    quickCreate.open = false;
    quickCreate.projectId = "";
    quickCreate.sprintId = "";
    quickCreate.name = "";
    quickCreate.epicId = "";
}

/* What a task made in `mode` adds for its epic: nothing in Epic mode, nor without a live epic of its project. */
/* `liveEpics` is null until the project's epics are read: a pre-filled epic is sent as it is then, and the server keeps it only if it is live in that project. */
export function epicFieldsFor(mode, epicId, liveEpics = []) {
    if (mode !== MODE_TASK || !epicId) return {};
    if (!liveEpics) return { epicId: String(epicId) };
    return liveEpics.some((epic) => String(epic._id) === String(epicId)) ? { epicId: String(epicId) } : {};
}

export function epicPayload({ name, description, projectId, me }) {
    const text = String(description || "").trim();
    return {
        name: String(name || "").trim(),
        projectId: String(projectId),
        priority: "medium",
        ...(text ? { description: text } : {}),
        ...(me ? { ownerUserId: String(me) } : {})
    };
}

export function readMode(storage = storageOf("sessionStorage")) {
    try {
        return storage && storage.getItem(MODE_KEY) === MODE_EPIC ? MODE_EPIC : MODE_TASK;
    } catch {
        return MODE_TASK;
    }
}

export function rememberMode(mode, storage = storageOf("sessionStorage")) {
    try {
        if (storage) storage.setItem(MODE_KEY, mode === MODE_EPIC ? MODE_EPIC : MODE_TASK);
    } catch {
        /* storage may be unavailable */
    }
}

/* Enter creates; Shift+Enter, or Enter with "Create another" on, creates and stays;
 * Cmd/Ctrl+Enter creates and opens the task. */
export function submitIntent(event, { keepOpen = false } = {}) {
    if (!event || event.key !== "Enter" || event.isComposing || event.altKey) return null;
    if (event.metaKey || event.ctrlKey) return "open";
    if (event.shiftKey || keepOpen) return "another";
    return "create";
}

const storageOf = (kind) => {
    try {
        return typeof window === "undefined" ? null : window[kind];
    } catch {
        return null;
    }
};

export function lastProjectKey(companyId, userId) {
    return `${LAST_PROJECT_KEY}.${companyId || ""}.${userId || ""}`;
}

export function readLastProject(companyId, userId, storage = storageOf("localStorage")) {
    try {
        return (storage && storage.getItem(lastProjectKey(companyId, userId))) || "";
    } catch {
        return "";
    }
}

export function rememberLastProject(companyId, userId, projectId, storage = storageOf("localStorage")) {
    try {
        if (storage && projectId) storage.setItem(lastProjectKey(companyId, userId), String(projectId));
    } catch {
        /* storage may be unavailable */
    }
}

export function readDraft(storage = storageOf("sessionStorage")) {
    try {
        return (storage && storage.getItem(DRAFT_KEY)) || "";
    } catch {
        return "";
    }
}

export function saveDraft(text, storage = storageOf("sessionStorage")) {
    try {
        if (!storage) return;
        const value = String(text || "").trim() ? String(text) : "";
        if (value) storage.setItem(DRAFT_KEY, value);
        else storage.removeItem(DRAFT_KEY);
    } catch {
        /* storage may be unavailable */
    }
}

const ready = (project) => Boolean(project
    && Array.isArray(project.taskStatusData) && project.taskStatusData.length
    && Array.isArray(project.taskTypeCounts) && project.taskTypeCounts.length);

const isOpen = (project) => project.statusType !== "close" && !project.deletedStatusKey;

/* The same rule the in-project add row applies (ListGroup's canCreate). `check(path, project)`
 * answers checkPermission against the rules that govern that project. */
export function canCreateTasksIn(project, check) {
    if (!ready(project) || !isOpen(project)) return false;
    if (check("task.task_create", project) !== true) return false;
    return project.isPersonal ? true : check("task.task_list", project) === true;
}

export function creatableProjects(projects, check) {
    const list = (projects || []).filter((p) => canCreateTasksIn(p, check));
    const personal = list.filter((p) => p.isPersonal);
    const others = list.filter((p) => !p.isPersonal).sort((a, b) => String(a.ProjectName || "").localeCompare(String(b.ProjectName || "")));
    return [...personal, ...others];
}

export function pickDefaultProject({ requestedId = "", routeProjectId = "", recentId = "", lastUsedId = "", projects = [] } = {}) {
    const has = (id) => id && projects.some((p) => String(p._id) === String(id));
    if (has(requestedId)) return String(requestedId);
    if (has(routeProjectId)) return String(routeProjectId);
    if (has(recentId)) return String(recentId);
    if (has(lastUsedId)) return String(lastUsedId);
    const personal = projects.find((p) => p.isPersonal);
    if (personal) return String(personal._id);
    return projects.length ? String(projects[0]._id) : "";
}

export function pickDefaultSprint(sprints, preferredId = "") {
    if (!sprints || !sprints.length) return "";
    const preferred = preferredId && sprints.find((s) => String(s.id) === String(preferredId));
    return String((preferred || sprints[0]).id);
}

export function defaultStatus(project) {
    const statuses = (project && project.taskStatusData) || [];
    return statuses.find((s) => s.type === "default_active") || statuses[0] || null;
}

export function hasPriorityApp(project, company) {
    const apps = (project && project.apps) || [];
    const on = apps.some((app) => app === "Priority" || (app && app.key === "Priority"));
    return Boolean(on && company && company.planFeature && company.planFeature.projectProjectApp);
}

/* The server refuses an assignee who cannot open the project. peopleOptions mirrors that rule, so the
 * creator joins the project's own people only where it would offer them, and nobody else is added. */
export function assigneeIdsFor(project, { me, seat, teams, rules, mayAssignOthers } = {}) {
    if (!project || !me) return [];
    if (project.isPersonal || !mayAssignOthers) return [me];
    const held = (project.AssigneeUserId || []).map(String);
    if (held.includes(me)) return held;
    const opens = peopleOptions({ project, seats: [{ ...seat, userId: me }], teams, rules, current: [] }).includes(me);
    return opens ? [me, ...held] : held;
}

/* A project's lists as the create dialog offers them: live lists only, no completed sprint, and none from a folder that
 * is not live or sits under one that is not. `folderName` is what the task stores of its folder;
 * `folderPath` is the path the dialog shows. Accepts the documents the sprintFolder API returns. */
export function listsOf(sprintDocs, folderDocs = []) {
    const live = (x) => Number((x && x.deletedStatusKey) || 0) === 0;
    const liveFolders = new Map(folderDocs.filter((f) => isLiveFolder(folderDocs, f)).map((f) => [String(f._id || f.id), f]));
    return (sprintDocs || [])
        .filter(live)
        .filter((s) => !isCompletedSprint(s))
        .filter((s) => !s.folderId || !folderDocs.length || liveFolders.has(String(s.folderId)))
        .map((s) => {
            const folder = s.folderId ? liveFolders.get(String(s.folderId)) : null;
            return {
                id: String(s._id || s.id),
                name: s.name || "",
                value: s.value,
                folderId: s.folderId ? String(s.folderId) : "",
                folderName: s.folderId ? ((folder && (folder.name || folder.folderName)) || s.folderName || "") : "",
                ...(folder ? { folderPath: folderPathLabel(folderDocs, folder) } : {})
            };
        });
}
