<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="wm-workspace">
                <div class="wm-sidebar">
                    <div class="wm-file-info">
                        <span class="wm-file-name">{{ file.name }}</span>
                        <button class="tool-link" @click="reset">{{ $t('Marketplace.pdf_clear') }}</button>
                    </div>

                    <div class="wm-field">
                        <label class="tool-label">{{ $t('Marketplace.pdf_watermark_text') }}</label>
                        <input v-model="text" class="ah-input tool-input" :placeholder="$t('Marketplace.pdf_watermark_placeholder')" />
                    </div>

                    <div class="wm-field">
                        <label class="tool-label">{{ $t('Marketplace.pdf_watermark_opacity') }}</label>
                        <div class="wm-range-row">
                            <input type="range" v-model.number="opacity" min="0.05" max="1" step="0.05" class="tool-range" />
                            <span class="tool-range-val">{{ Math.round(opacity * 100) }}%</span>
                        </div>
                    </div>

                    <div class="wm-field">
                        <label class="tool-label">{{ $t('Marketplace.pdf_watermark_size') }}</label>
                        <div class="wm-range-row">
                            <input type="range" v-model.number="fontSize" min="10" max="120" step="2" class="tool-range" />
                            <span class="tool-range-val">{{ `${fontSize}px` }}</span>
                        </div>
                    </div>

                    <div class="wm-field">
                        <label class="tool-label">{{ $t('Marketplace.pdf_rotation') }}</label>
                        <div class="wm-range-row">
                            <input type="range" v-model.number="rotation" min="-90" max="90" step="5" class="tool-range" />
                            <span class="tool-range-val">{{ rotation }}°</span>
                        </div>
                    </div>

                    <div class="wm-field">
                        <label class="tool-label">{{ $t('Marketplace.pdf_color') }}</label>
                        <div class="wm-color-row">
                            <input type="color" v-model="color" class="wm-color-input" />
                            <span class="tool-range-val">{{ color }}</span>
                        </div>
                    </div>

                    <div class="wm-actions">
                        <button class="tool-btn" :disabled="!text.trim() || processing" @click="run">
                            {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_watermark') }}
                        </button>
                    </div>
                </div>

                <div class="wm-preview">
                    <PagePreview ref="previewRef" :file="file" :page="previewPage" @loaded="onLoaded" @update:page="previewPage = $event">
                        <template #default="{ pageWidth, pageHeight }">
                            <div v-if="text.trim()" class="wm-overlay"
                                :style="{ width: pageWidth + 'px', height: pageHeight + 'px' }">
                                <div class="wm-text"
                                    :style="{
                                        fontSize: fontSize * (pageWidth / 600) + 'px',
                                        color: color,
                                        opacity: opacity,
                                        transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                                    }">
                                    {{ text }}
                                </div>
                            </div>
                        </template>
                    </PagePreview>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import PagePreview from '../PagePreview.vue';
import { addWatermark } from '../pdfOperations';

const emit = defineEmits(['done']);
const file = ref(null);
const previewPage = ref(1);
const previewRef = ref(null);
const text = ref('');
const opacity = ref(0.3);
const fontSize = ref(50);
const rotation = ref(-45);
const color = ref('#888888');
const processing = ref(false);

function onLoaded() {}
function reset() { file.value = null; text.value = ''; }

async function run() {
    processing.value = true;
    try {
        const data = await addWatermark(file.value, text.value, {
            opacity: opacity.value,
            fontSize: fontSize.value,
            rotation: rotation.value,
            color: color.value,
        });
        emit('done', { data, filename: file.value.name.replace('.pdf', '_watermarked.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; overflow: hidden; display: flex; flex-direction: column; }

.wm-workspace { flex: 1; display: flex; overflow: hidden; }

.wm-sidebar {
    width: 300px; min-width: 260px; border-right: 1px solid var(--border);
    padding: 16px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto;
}
.wm-file-info { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.wm-file-name { font-size: 13px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }

.wm-field { display: flex; flex-direction: column; gap: 4px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.tool-input { font-size: 14px; }
.wm-range-row { display: flex; align-items: center; gap: 8px; }
.tool-range { flex: 1; }
.tool-range-val { font-size: 11px; color: var(--ink-muted); min-width: 40px; }

.wm-color-row { display: flex; align-items: center; gap: 8px; }
.wm-color-input { width: 36px; height: 28px; border: 1px solid var(--border); border-radius: 4px; padding: 1px; cursor: pointer; }

.wm-actions { margin-top: auto; }
.tool-btn { width: 100%; padding: 10px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }

.wm-preview { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 16px; overflow-y: auto; background: var(--surface-sunken); }

.wm-overlay {
    position: absolute; top: 0; left: 0; display: flex; align-items: center; justify-content: center;
    pointer-events: none; overflow: hidden;
}
.wm-text {
    position: absolute; left: 50%; top: 50%;
    white-space: nowrap; font-weight: 700; letter-spacing: 4px; text-transform: uppercase;
    user-select: none; pointer-events: none;
}

@media (max-width: 700px) {
    .wm-workspace { flex-direction: column; }
    .wm-sidebar { width: 100%; border-right: none; border-bottom: 1px solid var(--border); }
}
</style>
