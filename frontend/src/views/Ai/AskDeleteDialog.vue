<template>
    <Teleport to="body">
        <div v-if="thread" class="ask-del__backdrop" data-test="ask-delete-dialog" @click.self="cancel">
            <div
                ref="card"
                class="ask-del"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="ask-del-title"
                aria-describedby="ask-del-body"
                @keydown.esc.prevent="cancel"
                @keydown.tab="keepFocus"
                @keydown.left.prevent="moveFocus(-1)"
                @keydown.right.prevent="moveFocus(1)"
                @keydown.enter.prevent="pressFocused"
            >
                <span class="ask-del__icon"><ShellIcon name="trash" :size="18" /></span>
                <h2 id="ask-del-title" class="ask-del__title">{{ $t('Ask.thread_delete_title') }}</h2>
                <p id="ask-del-body" class="ask-del__body">
                    {{ $t('Ask.thread_delete_body', { title: thread.title || $t('Ask.history_untitled') }) }}
                </p>
                <div class="ask-del__foot">
                    <button ref="cancelButton" type="button" class="ah-btn ah-btn--secondary" :disabled="busy" data-test="ask-delete-cancel" @click="cancel">
                        {{ $t('Ask.thread_delete_cancel') }}
                    </button>
                    <button type="button" class="ah-btn ah-btn--danger" :disabled="busy" data-test="ask-delete-confirm" @click="$emit('confirm', thread)">
                        {{ busy ? $t('Ask.thread_deleting') : $t('Ask.thread_delete_short') }}
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup>
import { nextTick, ref, watch } from "vue";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";

defineOptions({ name: "AskDeleteDialog" });

const props = defineProps({
    thread: { type: Object, default: null },
    busy: { type: Boolean, default: false }
});
const emit = defineEmits(["confirm", "cancel"]);

const card = ref(null);
const cancelButton = ref(null);
let returnTo = null;

const cancel = () => {
    if (!props.busy) emit("cancel");
};

// Focus starts on Cancel, the safe choice, stays inside the dialog, and goes back where it came from on close.
watch(() => props.thread, (thread) => {
    if (thread) {
        returnTo = document.activeElement;
        nextTick(() => cancelButton.value?.focus());
    } else if (returnTo && document.contains(returnTo)) {
        returnTo.focus();
        returnTo = null;
    }
});

const buttons = () => (card.value ? [...card.value.querySelectorAll("button:not(:disabled)")] : []);

// Left and right move between Cancel and Delete, and stop at either end.
const moveFocus = (by) => {
    const list = buttons();
    const at = list.indexOf(document.activeElement);
    list[Math.min(list.length - 1, Math.max(0, (at < 0 ? 0 : at) + by))]?.focus();
};

// Enter presses whichever of the two has the focus; the focus never leaves them.
const pressFocused = () => {
    const focused = buttons().find((button) => button === document.activeElement);
    (focused || cancelButton.value)?.click();
};

const keepFocus = (event) => {
    const list = buttons();
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
};
</script>

<style>
.ask-del__backdrop { position: fixed; inset: 0; z-index: 1100; display: flex; align-items: center; justify-content: center; padding: var(--sp-4); background: var(--scrim); }
.ask-del { width: min(400px, 100%); box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-2); padding: 20px; border-radius: var(--r-modal); background: var(--surface); color: var(--ink); box-shadow: var(--shadow-modal); font-family: var(--font-ui); }
.ask-del__icon { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; margin-bottom: var(--sp-1); border-radius: 50%; background: var(--danger-bg); color: var(--danger-ink); }
.ask-del__title { margin: 0; font-size: 16px; font-weight: 600; }
.ask-del__body { margin: 0; color: var(--ink-2); line-height: 1.5; overflow-wrap: anywhere; }
.ask-del__foot { display: flex; justify-content: flex-end; gap: var(--sp-2); width: 100%; margin-top: var(--sp-3); }
.ask-del__foot .ah-btn:focus { outline: none; box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--brand); }
.ask-del__foot .ah-btn--danger:focus { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--danger); }
</style>
