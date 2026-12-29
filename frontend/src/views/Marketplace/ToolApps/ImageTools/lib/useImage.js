import { ref, shallowRef, onBeforeUnmount } from 'vue';
import { loadImage, assertSize } from './canvas';
import { MAX_MEGAPIXELS, MAX_SIDE } from './formats';

const MESSAGES = {
    too_large: ['ImageTools.too_large', { max: MAX_MEGAPIXELS, side: MAX_SIDE }],
    empty: ['ImageTools.unreadable'],
    unreadable: ['ImageTools.unreadable'],
    file_too_big: ['ImageTools.file_too_big', { max: 20 }],
    format_unsupported: ['ImageTools.format_unsupported'],
    encode_failed: ['ImageTools.encode_failed'],
    no_canvas: ['ImageTools.encode_failed'],
};

export function errorText(t, error) {
    if (!error) return '';
    const known = MESSAGES[error.code];
    if (known) return t(known[0], known[1] || {});
    return t('ToolApps.error_prefix', { message: error.message || String(error) });
}

export function useImageFile() {
    const file = shallowRef(null);
    const image = shallowRef(null);
    const url = ref('');
    const error = shallowRef(null);
    const loading = ref(false);

    function clear() {
        image.value?.close();
        if (url.value) URL.revokeObjectURL(url.value);
        file.value = null;
        image.value = null;
        url.value = '';
        error.value = null;
    }

    async function load(next) {
        clear();
        if (!next) return null;
        loading.value = true;
        try {
            const loaded = await loadImage(next);
            try { assertSize(loaded.width, loaded.height); } catch (e) { loaded.close(); throw e; }
            file.value = next;
            image.value = loaded;
            url.value = URL.createObjectURL(next);
            return loaded;
        } catch (e) {
            error.value = e;
            return null;
        } finally {
            loading.value = false;
        }
    }

    onBeforeUnmount(clear);
    return { file, image, url, error, loading, load, clear };
}

export function useObjectUrl() {
    const url = ref('');
    const set = (blob) => {
        if (url.value) URL.revokeObjectURL(url.value);
        url.value = blob ? URL.createObjectURL(blob) : '';
    };
    onBeforeUnmount(() => set(null));
    return { url, set };
}

/* Runs the newest request only: a slider dragged quickly starts many renders and only the last one matters. */
export function useLatestRun(delay = 150) {
    let timer = null;
    let token = 0;
    const busy = ref(false);
    function schedule(work) {
        clearTimeout(timer);
        const mine = ++token;
        timer = setTimeout(async () => {
            busy.value = true;
            try { await work(() => mine === token); } finally { if (mine === token) busy.value = false; }
        }, delay);
    }
    onBeforeUnmount(() => { clearTimeout(timer); token++; });
    return { schedule, busy };
}
