import { onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import * as env from "@/config/env";
import { apiRequest } from "@/services";

const WIP_KEY = "ah.wip";

/* The limit lives on the status entry inside project.taskStatusData, which the board columns are already built from, so
 * `column.wipLimit` is the value once one has been set. The per-viewer localStorage map is only a fallback: it still
 * answers for projects that never had a limit saved, and for the assignee / priority / due-date groupings, which have no
 * status document to hang one on. */
export function useWipLimits({ projectData, companyId, groupValue, tasksCount }) {
    const { t } = useI18n();
    const openFor = ref("");
    const error = ref("");
    const limits = ref({});
    // Held here as well as written back to the project, because the columns are rebuilt from a grouping snapshot taken before the save.
    const saved = ref({});

    const storageKey = () => `${WIP_KEY}.${projectData.value?._id}`;
    const readLimits = () => {
        try {
            limits.value = JSON.parse(localStorage.getItem(storageKey()) || "{}");
        } catch (failure) {
            limits.value = {};
        }
    };
    readLimits();
    watch(() => projectData.value?._id, () => { saved.value = {}; readLimits(); });
    watch(openFor, () => { error.value = ""; });

    const limitOf = (column) => {
        const key = column?.key;
        const held = Object.prototype.hasOwnProperty.call(saved.value, key) ? saved.value[key] : column?.wipLimit;
        if (held !== undefined && held !== null && held !== "") return Number(held) || 0;
        return Number(limits.value[key] || 0);
    };
    const isAt = (column) => limitOf(column) > 0 && tasksCount(column) >= limitOf(column);
    const isOver = (column) => limitOf(column) > 0 && tasksCount(column) > limitOf(column);

    const rememberLocally = (column, limit) => {
        limits.value = { ...limits.value, [column.key]: limit };
        try {
            localStorage.setItem(storageKey(), JSON.stringify(limits.value));
        } catch (failure) {
            // Private-mode storage refuses writes; the in-memory map still answers.
        }
    };

    const apply = (column, limit) => {
        saved.value = { ...saved.value, [column.key]: limit };
        const statuses = projectData.value?.taskStatusData;
        const entry = Array.isArray(statuses) ? statuses.find((status) => String(status.key) === String(column.key)) : null;
        if (entry) entry.wipLimit = limit;
    };

    const setLimit = async (column, value) => {
        const limit = Math.max(0, Number(value) || 0);
        const projectId = projectData.value?._id;
        if (Number(groupValue.value) !== 0 || !projectId) {
            rememberLocally(column, limit);
            openFor.value = "";
            return;
        }
        error.value = "";
        try {
            const body = (await apiRequest("post", env.PROJECT_WIP_LIMIT, {
                companyId: companyId.value,
                projectId: String(projectId),
                statusKey: column.key,
                wipLimit: limit || null,
            }))?.data;
            if (!body || body.status !== true) {
                error.value = (body && body.statusText) || t("Gaps.wip_save_failed");
                return;
            }
            apply(column, body.data?.wipLimit ?? null);
            rememberLocally(column, limit);
            openFor.value = "";
        } catch (failure) {
            error.value = t("Gaps.wip_save_failed");
        }
    };

    const toggle = (column) => { openFor.value = openFor.value === column.key ? "" : column.key; };
    const close = () => { openFor.value = ""; };
    document.addEventListener("click", close);
    onUnmounted(() => document.removeEventListener("click", close));

    return { openFor, error, limitOf, isAt, isOver, setLimit, toggle, countOf: tasksCount };
}
