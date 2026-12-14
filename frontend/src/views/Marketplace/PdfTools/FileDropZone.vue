<template>
    <div
        class="fdz"
        :class="{ 'fdz--over': dragging }"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
        @click="openPicker"
    >
        <input ref="fileInput" type="file" :accept="accept" :multiple="multiple" class="fdz-input" @change="onSelect" />
        <div class="fdz-content">
            <span class="fdz-icon">📄</span>
            <span class="fdz-label">{{ label || $t('Marketplace.pdf_drop_files') }}</span>
        </div>
    </div>
</template>

<script setup>
import { ref } from 'vue';

const props = defineProps({
    accept: { type: String, default: '.pdf' },
    multiple: { type: Boolean, default: false },
    label: { type: String, default: '' },
});

const emit = defineEmits(['files']);
const fileInput = ref(null);
const dragging = ref(false);

function openPicker() { fileInput.value?.click(); }

function onSelect(e) {
    const files = Array.from(e.target.files || []);
    if (files.length) emit('files', files);
    e.target.value = '';
}

function onDrop(e) {
    dragging.value = false;
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) emit('files', props.multiple ? files : [files[0]]);
}
</script>

<style scoped>
.fdz {
    display: flex; align-items: center; justify-content: center;
    min-height: 160px; border: 2px dashed var(--border); border-radius: 12px;
    background: var(--surface); cursor: pointer; transition: border-color 0.15s, background 0.15s;
}
.fdz:hover, .fdz--over { border-color: var(--brand); background: var(--brand-faint); }
.fdz-input { display: none; }
.fdz-content { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 24px; }
.fdz-icon { font-size: 32px; }
.fdz-label { font-size: 14px; color: var(--ink-muted); text-align: center; }
</style>
