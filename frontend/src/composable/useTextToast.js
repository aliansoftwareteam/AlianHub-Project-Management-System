import { useToast } from "vue-toast-notification";
import { escapeHtml } from "@/utils/notificationHtml";

/* The toast library writes its message as HTML, so one that holds a name someone typed, or an answer of the server that
 * does, goes through here. */
export function useTextToast() {
    const toast = useToast();
    const shown = (kind) => (message, options) => toast[kind](escapeHtml(message), options);
    return { success: shown("success"), error: shown("error") };
}
