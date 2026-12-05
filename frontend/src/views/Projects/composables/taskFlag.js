import { inject, ref } from "vue";
import { useStore } from "vuex";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import { useGetterFunctions } from "@/composable";
import taskClass from "@/utils/TaskOperations";
import { postTaskComment } from "@/utils/aiApply";
import { FLAG_REASON_MAX, isFlagged, openFlagDialog } from "./taskFlagState";

export * from "./taskFlagState";

const TOAST = { position: "top-right" };

export function useTaskFlag() {
    const { t } = useI18n();
    const $toast = useToast();
    const { getters } = useStore();
    const { getUser } = useGetterFunctions();
    const userId = inject("$userId", ref(""));

    function userData() {
        const me = getUser(userId.value) || {};
        return { id: me.id || String(userId.value || ""), Employee_Name: me.Employee_Name || "", companyOwnerId: getters["settings/companyOwnerDetail"]?.userId || "" };
    }

    /* The reason also goes in the comments, so the discussion carries it; a comment the person may not post leaves the flag as it is. */
    async function setFlag(task, flagged, reason = "") {
        const kept = flagged ? String(reason || "").trim().slice(0, FLAG_REASON_MAX) : "";
        try {
            await taskClass.updateFlag({ task, flagged, reason: kept, userData: userData() });
        } catch (error) {
            $toast.error(t(flagged ? "TaskFlag.flag_failed" : "TaskFlag.unflag_failed"), TOAST);
            return false;
        }
        if (kept) await postTaskComment(task, t("TaskFlag.comment", { reason: kept })).catch(() => null);
        $toast.success(t(flagged ? "TaskFlag.flagged" : "TaskFlag.unflagged"), TOAST);
        return true;
    }

    return {
        toggle: (task) => (isFlagged(task) ? setFlag(task, false) : openFlagDialog(task)),
        setFlag
    };
}
