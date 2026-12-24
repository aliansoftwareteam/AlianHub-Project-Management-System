import { onBeforeUnmount, watch } from "vue";
import { useStore } from "vuex";

export const EPICS_CHANGED_EVENT = "epicsChanged";
export const GATHER_MS = 500;

/* Calls `reload` once per burst of epic changes in the project `projectId()` names. The socket is
 * replaced when the connection is made again, so the listener follows the store's instance. */
export function useEpicsChanged(projectId, reload) {
    const store = useStore();
    let listening = null;
    let timer = null;

    const onChange = (payload) => {
        const id = String(projectId() || "");
        if (!id || String(payload?.projectId || "") !== id) return;
        clearTimeout(timer);
        timer = setTimeout(reload, GATHER_MS);
    };

    const listenOn = (socket) => {
        if (listening) listening.off(EPICS_CHANGED_EVENT, onChange);
        listening = socket && typeof socket.on === "function" ? socket : null;
        if (listening) listening.on(EPICS_CHANGED_EVENT, onChange);
    };

    watch(() => store.getters["settings/getSocketInstance"], listenOn, { immediate: true });

    onBeforeUnmount(() => {
        clearTimeout(timer);
        listenOn(null);
    });
}
