import { onBeforeUnmount, unref, watch } from 'vue';
import { useStore } from 'vuex';

export const PLUGINS_EVENT = 'pluginsChanged';

/* The socket is passed in: the shell that provides it cannot inject it. */
export function usePluginsSync(socket) {
    const { dispatch } = useStore();
    let bound = null;

    const onChanged = (change) => dispatch('plugins/handlePluginEvent', change);

    function unbind() {
        bound?.off?.(PLUGINS_EVENT, onChanged);
        bound = null;
    }

    function bind() {
        const live = unref(socket);
        if (live === bound) return;
        unbind();
        if (!live?.on) return;
        bound = live;
        live.on(PLUGINS_EVENT, onChanged);
    }

    watch(() => unref(socket), bind, { immediate: true });
    onBeforeUnmount(unbind);
}
