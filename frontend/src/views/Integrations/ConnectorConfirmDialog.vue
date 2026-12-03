<template>
    <Teleport to="body">
        <div v-if="open" class="cx-confirm__backdrop" data-test="cx-confirm" @click.self="cancel">
            <div
                ref="card"
                class="cx-confirm"
                role="alertdialog"
                aria-modal="true"
                :aria-labelledby="`${uid}-title`"
                :aria-describedby="`${uid}-body`"
                @keydown.esc.prevent="cancel"
                @keydown.tab="keepFocus"
                @keydown.left.prevent="moveFocus(-1)"
                @keydown.right.prevent="moveFocus(1)"
                @keydown.enter.prevent="pressFocused"
            >
                <span class="cx-confirm__icon"><ShellIcon :name="icon" :size="18" /></span>
                <h2 :id="`${uid}-title`" class="cx-confirm__title">{{ title }}</h2>
                <p :id="`${uid}-body`" class="cx-confirm__body">{{ body }}</p>
                <div class="cx-confirm__foot">
                    <button ref="cancelButton" type="button" class="ah-btn ah-btn--secondary" :disabled="busy" data-test="cx-confirm-cancel" @click="cancel">{{ cancelLabel }}</button>
                    <button type="button" class="ah-btn ah-btn--danger" :disabled="busy" :data-test="okTest" @click="$emit('confirm')">{{ busy ? busyLabel : confirmLabel }}</button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup>
import { nextTick, ref, useId, watch } from "vue";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";

defineOptions({ name: "ConnectorConfirmDialog" });

const props = defineProps({
    open: { type: Boolean, default: false },
    title: { type: String, required: true },
    body: { type: String, default: "" },
    confirmLabel: { type: String, required: true },
    busyLabel: { type: String, default: "" },
    cancelLabel: { type: String, required: true },
    icon: { type: String, default: "logout" },
    busy: { type: Boolean, default: false },
    okTest: { type: String, default: "cx-confirm-ok" }
});
const emit = defineEmits(["confirm", "cancel"]);

const uid = `cx-confirm-${useId()}`;
const card = ref(null);
const cancelButton = ref(null);
let returnTo = null;

const cancel = () => {
    if (!props.busy) emit("cancel");
};

// Focus starts on Cancel, the safe choice, stays inside the dialog, and goes back where it came from on close.
watch(() => props.open, (open) => {
    if (open) {
        returnTo = document.activeElement;
        nextTick(() => cancelButton.value?.focus());
    } else if (returnTo && document.contains(returnTo)) {
        returnTo.focus();
        returnTo = null;
    }
}, { immediate: true });

const buttons = () => (card.value ? [...card.value.querySelectorAll("button:not(:disabled)")] : []);

const moveFocus = (by) => {
    const list = buttons();
    const at = list.indexOf(document.activeElement);
    list[Math.min(list.length - 1, Math.max(0, (at < 0 ? 0 : at) + by))]?.focus();
};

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
.cx-confirm__backdrop { position: fixed; inset: 0; z-index: 1100; display: flex; align-items: center; justify-content: center; padding: var(--sp-4); background: var(--scrim); }
.cx-confirm { width: min(400px, 100%); box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-2); padding: 20px; border-radius: var(--r-modal); background: var(--surface); color: var(--ink); box-shadow: var(--shadow-modal); font-family: var(--font-ui); }
.cx-confirm__icon { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; margin-bottom: var(--sp-1); border-radius: 50%; background: var(--danger-bg); color: var(--danger-ink); }
.cx-confirm__title { margin: 0; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
.cx-confirm__body { margin: 0; color: var(--ink-2); line-height: 1.5; overflow-wrap: anywhere; }
.cx-confirm__foot { display: flex; justify-content: flex-end; gap: var(--sp-2); width: 100%; margin-top: var(--sp-3); }
.cx-confirm__foot .ah-btn:focus { outline: none; box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--brand); }
.cx-confirm__foot .ah-btn--danger:focus { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--danger); }
</style>
