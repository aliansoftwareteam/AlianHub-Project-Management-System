<template>
    <div
        class="tfd"
        :class="{ 'tfd--over': dragging }"
        role="button"
        tabindex="0"
        data-test="tool-drop"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
        @click="openPicker"
        @keydown.enter.prevent="openPicker"
        @keydown.space.prevent="openPicker"
        @paste="onPaste"
    >
        <input ref="fileInput" type="file" :accept="accept" :multiple="multiple" class="tfd-input" data-test="tool-file-input" @change="onSelect" />
        <span class="tfd-icon" aria-hidden="true">{{ icon }}</span>
        <span class="tfd-label">{{ label || $t('ToolApps.drop_files') }}</span>
        <span v-if="hint" class="tfd-hint">{{ hint }}</span>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import { acceptsFile } from './fileAccept';

const props = defineProps({
    accept: { type: String, default: '' },
    multiple: { type: Boolean, default: false },
    label: { type: String, default: '' },
    hint: { type: String, default: '' },
    icon: { type: String, default: '📁' },
});

const emit = defineEmits(['files']);
const fileInput = ref(null);
const dragging = ref(false);

const keep = (files) => {
    const accepted = files.filter((file) => acceptsFile(props.accept, file));
    return props.multiple ? accepted : accepted.slice(0, 1);
};

function send(files) {
    const kept = keep(files);
    if (kept.length) emit('files', kept);
}

function openPicker() { fileInput.value?.click(); }

function onSelect(event) {
    send(Array.from(event.target.files || []));
    event.target.value = '';
}

function onDrop(event) {
    dragging.value = false;
    send(Array.from(event.dataTransfer?.files || []));
}

function onPaste(event) {
    send(Array.from(event.clipboardData?.files || []));
}
</script>

<style scoped>
.tfd {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
    min-height: 160px; padding: 24px; border: 2px dashed var(--border); border-radius: 12px;
    background: var(--surface); cursor: pointer; transition: border-color 0.15s, background 0.15s;
}
.tfd:hover, .tfd:focus-visible, .tfd--over { border-color: var(--brand); background: var(--brand-tint); outline: none; }
.tfd-input { display: none; }
.tfd-icon { font-size: 32px; }
.tfd-label { font-size: 14px; color: var(--ink-2); text-align: center; }
.tfd-hint { font-size: 12px; color: var(--ink-2); text-align: center; }
</style>
