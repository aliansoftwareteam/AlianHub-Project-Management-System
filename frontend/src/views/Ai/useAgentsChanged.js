import { inject, onBeforeUnmount, watch } from "vue";
import { AGENTS_CHANGED_EVENT } from "./agentFeed";

/* Hands every change the server tells about agents to `heard` while the component is on screen, also on a socket that
 * was opened again. */
export const useAgentsChanged = (heard) => {
    const socket = inject("$socket", null);
    watch(() => socket?.value, (next, previous) => {
        previous?.off?.(AGENTS_CHANGED_EVENT, heard);
        next?.on?.(AGENTS_CHANGED_EVENT, heard);
    }, { immediate: true });
    onBeforeUnmount(() => socket?.value?.off?.(AGENTS_CHANGED_EVENT, heard));
};
