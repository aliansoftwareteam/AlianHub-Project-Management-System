<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="pn-workspace">
                <div class="pn-sidebar">
                    <div class="pn-file-info">
                        <span class="pn-file-name">{{ file.name }}</span>
                        <button class="tool-link" @click="file = null">{{ $t('Marketplace.pdf_clear') }}</button>
                    </div>

                    <div class="pn-field">
                        <label class="tool-label">{{ $t('Marketplace.pdf_format') }}</label>
                        <select v-model="format" class="ah-input tool-input">
                            <option value="{n}">{n}</option>
                            <option value="{n} / {total}">{n} / {total}</option>
                            <option value="Page {n}">Page {n}</option>
                            <option value="- {n} -">- {n} -</option>
                        </select>
                    </div>

                    <div class="pn-field">
                        <label class="tool-label">{{ $t('Marketplace.pdf_position') }}</label>
                        <div class="pn-pos-grid">
                            <button v-for="pos in positions" :key="pos.value"
                                :class="['pn-pos-btn', { active: position === pos.value }]"
                                @click="position = pos.value">
                                {{ pos.label }}
                            </button>
                        </div>
                    </div>

                    <div class="pn-field">
                        <label class="tool-label">{{ $t('Marketplace.pdf_watermark_size') }}</label>
                        <div class="pn-range-row">
                            <input type="range" v-model.number="fontSize" min="8" max="24" step="1" class="tool-range" />
                            <span class="tool-range-val">{{ fontSize }}px</span>
                        </div>
                    </div>

                    <div class="pn-field">
                        <label class="tool-label">{{ $t('Marketplace.pdf_start_number') }}</label>
                        <input type="number" v-model.number="startNum" min="1" class="ah-input tool-input-sm" />
                    </div>

                    <label class="pn-check">
                        <input type="checkbox" v-model="skipFirst" />
                        {{ $t('Marketplace.pdf_skip_first_page') }}
                    </label>

                    <div class="pn-actions">
                        <button class="tool-btn" :disabled="processing" @click="run">
                            {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_page_numbers') }}
                        </button>
                    </div>
                </div>

                <div class="pn-preview">
                    <PagePreview ref="previewRef" :file="file" :page="previewPage" @loaded="onLoaded" @update:page="previewPage = $event">
                        <template #default="{ pageWidth }">
                            <div class="pn-number-overlay" :style="numberStyle(pageWidth)">
                                {{ previewText }}
                            </div>
                        </template>
                    </PagePreview>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import PagePreview from '../PagePreview.vue';
import { addPageNumbers } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const previewPage = ref(1);
const previewRef = ref(null);
const pageCount = ref(0);
const format = ref('{n}');
const position = ref('bottom-center');
const fontSize = ref(12);
const startNum = ref(1);
const skipFirst = ref(false);
const processing = ref(false);

const positions = [
    { value: 'top-left', label: '↖' },
    { value: 'top-center', label: '↑' },
    { value: 'top-right', label: '↗' },
    { value: 'bottom-left', label: '↙' },
    { value: 'bottom-center', label: '↓' },
    { value: 'bottom-right', label: '↘' },
];

const previewText = computed(() => {
    if (skipFirst.value && previewPage.value === 1) return '';
    const n = startNum.value + previewPage.value - 1 - (skipFirst.value ? 1 : 0);
    return format.value.replace('{n}', n).replace('{total}', pageCount.value - (skipFirst.value ? 1 : 0));
});

function numberStyle(pw) {
    const s = { position: 'absolute', fontSize: fontSize.value * (pw / 600) + 'px', color: '#333', pointerEvents: 'none' };
    const pad = 12;
    if (position.value.includes('top')) s.top = pad + 'px'; else s.bottom = pad + 'px';
    if (position.value.includes('left')) s.left = pad + 'px';
    else if (position.value.includes('right')) s.right = pad + 'px';
    else { s.left = '50%'; s.transform = 'translateX(-50%)'; }
    return s;
}

function onLoaded({ pageCount: pc }) { pageCount.value = pc; }

async function run() {
    processing.value = true;
    try {
        const data = await addPageNumbers(file.value, {
            format: format.value,
            position: position.value,
            fontSize: fontSize.value,
            startNum: startNum.value,
            skipFirst: skipFirst.value,
        });
        emit('done', { data, filename: file.value.name.replace('.pdf', '_numbered.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; overflow: hidden; display: flex; flex-direction: column; }

.pn-workspace { flex: 1; display: flex; overflow: hidden; }

.pn-sidebar {
    width: 280px; min-width: 240px; border-right: 1px solid var(--border);
    padding: 16px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto;
}
.pn-file-info { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.pn-file-name { font-size: 13px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }

.pn-field { display: flex; flex-direction: column; gap: 4px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; }
.tool-input-sm { width: 70px; font-size: 14px; }

.pn-pos-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
.pn-pos-btn { padding: 6px; font-size: 16px; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); cursor: pointer; }
.pn-pos-btn.active { border-color: var(--brand); background: var(--brand-faint); }
.pn-pos-btn:hover { border-color: var(--brand); }

.pn-range-row { display: flex; align-items: center; gap: 8px; }
.tool-range { flex: 1; }
.tool-range-val { font-size: 11px; color: var(--ink-muted); min-width: 40px; }

.pn-check { font-size: 13px; color: var(--ink); display: flex; align-items: center; gap: 6px; cursor: pointer; }

.pn-actions { margin-top: auto; }
.tool-btn { width: 100%; padding: 10px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }

.pn-preview { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 16px; overflow-y: auto; background: var(--surface-sunken); }

.pn-number-overlay { font-family: serif; font-weight: 400; user-select: none; }

@media (max-width: 700px) {
    .pn-workspace { flex-direction: column; }
    .pn-sidebar { width: 100%; border-right: none; border-bottom: 1px solid var(--border); }
}
</style>
