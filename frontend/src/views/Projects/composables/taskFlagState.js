import { reactive } from "vue";

export const FLAG_REASON_MAX = 500;

export const isFlagged = (task) => task?.flagged === true;

/* Rows only ask; TaskFlagDialog, mounted once in the shell, saves, so a row needs no store or toast of its own. */
export const flagDialog = reactive({ open: false, task: null, unflag: null });

export function openFlagDialog(task) {
    flagDialog.task = task;
    flagDialog.open = true;
}

export function requestUnflag(task) {
    flagDialog.unflag = task;
}

export function closeFlagDialog() {
    flagDialog.open = false;
    flagDialog.task = null;
}
