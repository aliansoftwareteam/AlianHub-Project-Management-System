<template>
    <div class="clm" @keydown="onKey" @focusout="onBlur">
        <button
            ref="trigger"
            type="button"
            class="ah-input clm__trigger"
            aria-haspopup="menu"
            :aria-expanded="open ? 'true' : 'false'"
            :aria-label="`${label}: ${current.label}`"
            :data-value="current.value"
            :data-test="testId"
            :disabled="disabled"
            @click="open ? close() : show()"
        >
            <ShellIcon :name="current.icon" :size="15" />
            <span>{{ current.label }}</span>
            <ShellIcon name="chevronDown" :size="14" />
        </button>
        <div v-if="open" ref="menu" class="ah-card clm__menu" role="menu" :aria-label="label">
            <button
                v-for="option in options"
                :key="option.value"
                type="button"
                role="menuitemradio"
                class="clm__item"
                :aria-checked="option.value === current.value ? 'true' : 'false'"
                :data-value="option.value"
                :data-test="`${testId}-${option.value}`"
                @click="pick(option.value)"
            >
                <ShellIcon :name="option.icon" :size="15" />
                <span class="clm__label">{{ option.label }}</span>
                <ShellIcon v-if="option.value === current.value" name="check" :size="14" />
            </button>
        </div>
    </div>
</template>

<script setup>
import { computed, nextTick, ref } from "vue";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";

defineOptions({ name: "ConnectorLevelMenu" });

const props = defineProps({
    value: { type: String, required: true },
    options: { type: Array, required: true },
    label: { type: String, required: true },
    testId: { type: String, required: true },
    disabled: { type: Boolean, default: false }
});
const emit = defineEmits(["pick"]);

const open = ref(false);
const trigger = ref(null);
const menu = ref(null);

const current = computed(() => props.options.find((option) => option.value === props.value) || props.options[0]);
const items = () => [...(menu.value?.querySelectorAll('[role="menuitemradio"]') || [])];

const show = async () => {
    open.value = true;
    await nextTick();
    items().find((item) => item.dataset.value === current.value.value)?.focus();
};
const close = () => {
    open.value = false;
    trigger.value?.focus();
};
const pick = (value) => {
    close();
    emit("pick", value);
};
const onBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) open.value = false;
};
const onKey = (event) => {
    if (!open.value) return;
    if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
    }
    const all = items();
    const at = all.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    all[(to + all.length) % all.length]?.focus();
};
</script>

<style scoped>
.clm { position: relative; }
.clm__trigger { display: inline-flex; align-items: center; gap: 8px; width: auto; cursor: pointer; }
.clm__trigger:disabled { cursor: default; }
.clm__menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 20; display: flex; flex-direction: column; min-width: 200px; padding: 6px; box-shadow: var(--shadow-pop); }
.clm__item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 0; background: transparent; text-align: left; font: var(--text-body); color: var(--ink); cursor: pointer; border-radius: var(--r-input); }
.clm__item:hover { background: var(--surface-hover); }
.clm__trigger:focus-visible, .clm__item:focus-visible { outline: none; box-shadow: var(--focus); }
.clm__label { flex: 1; }
</style>
