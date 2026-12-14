<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="sign-workspace">
                <div class="sign-sidebar">
                    <div class="sign-file-info">
                        <span class="sign-file-name">{{ file.name }}</span>
                        <button class="tool-link" @click="reset">{{ $t('Marketplace.pdf_clear') }}</button>
                    </div>

                    <div class="sign-tabs">
                        <button :class="['sign-tab', { active: mode === 'draw' }]" @click="mode = 'draw'">{{ $t('Marketplace.pdf_draw') }}</button>
                        <button :class="['sign-tab', { active: mode === 'type' }]" @click="mode = 'type'">{{ $t('Marketplace.pdf_type') }}</button>
                    </div>

                    <div v-if="mode === 'draw'" class="sign-draw-area">
                        <canvas ref="drawCanvas" width="320" height="120" class="sign-canvas"
                            @pointerdown="startDraw" @pointermove="drawMove" @pointerup="stopDraw" @pointerleave="stopDraw"
                        ></canvas>
                        <button class="tool-link" @click="clearCanvas">{{ $t('Marketplace.pdf_clear') }}</button>
                    </div>

                    <div v-if="mode === 'type'" class="sign-type-area">
                        <input v-model="typedName" class="ah-input sign-type-input" :placeholder="$t('Marketplace.pdf_type_name')" />
                        <div class="sign-font-picker">
                            <button v-for="f in fonts" :key="f" :class="['sign-font-btn', { active: selectedFont === f }]"
                                :style="{ fontFamily: f }" @click="selectedFont = f">
                                {{ typedName || 'Signature' }}
                            </button>
                        </div>
                    </div>

                    <div class="sign-options">
                        <div class="sign-size-row">
                            <label class="tool-label">{{ $t('Marketplace.pdf_size') }}</label>
                            <input type="range" v-model.number="sigSize" min="50" max="300" step="10" class="tool-range" />
                            <span class="tool-range-val">{{ `${sigSize}px` }}</span>
                        </div>
                    </div>

                    <div class="sign-actions">
                        <button class="tool-btn" :disabled="!hasSignature || !placed || processing" @click="run">
                            {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_apply_signature') }}
                        </button>
                    </div>
                </div>

                <div class="sign-preview">
                    <PagePreview ref="previewRef" :file="file" :page="previewPage" @loaded="onLoaded" @update:page="previewPage = $event">
                        <template #default>
                            <div v-if="hasSignature" ref="sigEl"
                                class="sign-draggable"
                                :class="{ dragging: isDragging }"
                                :style="sigStyle()"
                                @pointerdown.stop="startSigDrag"
                            >
                                <canvas v-if="mode === 'draw'" ref="sigPreviewCanvas" class="sign-preview-img"></canvas>
                                <div v-else class="sign-typed-preview" :style="{ fontFamily: selectedFont, fontSize: sigSize * 0.4 + 'px' }">
                                    {{ typedName }}
                                </div>
                                <div class="sign-resize-handle" @pointerdown.stop="startSigResize"></div>
                            </div>
                        </template>
                    </PagePreview>
                    <p v-if="hasSignature && !placed" class="sign-hint">{{ $t('Marketplace.pdf_drag_signature') }}</p>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import PagePreview from '../PagePreview.vue';
import { PDFDocument } from 'pdf-lib';

const emit = defineEmits(['done']);

const file = ref(null);
const mode = ref('draw');
const previewPage = ref(1);
const pageCount = ref(0);
const processing = ref(false);
const previewRef = ref(null);

const drawCanvas = ref(null);
const sigPreviewCanvas = ref(null);
const sigEl = ref(null);
const drawing = ref(false);
const hasDrawn = ref(false);

const typedName = ref('');
const selectedFont = ref('cursive');
const fonts = ['cursive', 'serif', 'Georgia', 'Times New Roman'];

const sigSize = ref(150);
const sigX = ref(0.6);
const sigY = ref(0.85);
const placed = ref(false);

const isDragging = ref(false);
let dragOffset = { x: 0, y: 0 };

const hasSignature = computed(() => {
    return mode.value === 'draw' ? hasDrawn.value : typedName.value.trim().length > 0;
});

function sigStyle() {
    return {
        left: (sigX.value * 100) + '%',
        top: (sigY.value * 100) + '%',
        width: sigSize.value + 'px',
        transform: 'translate(-50%, -50%)',
        cursor: isDragging.value ? 'grabbing' : 'grab',
    };
}

let ctx;
function initCanvas() {
    if (!drawCanvas.value) return;
    ctx = drawCanvas.value.getContext('2d');
    ctx.strokeStyle = '#1a1a2e';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
}

function startDraw(e) {
    if (!ctx) initCanvas();
    drawing.value = true;
    hasDrawn.value = true;
    const rect = drawCanvas.value.getBoundingClientRect();
    const scaleX = drawCanvas.value.width / rect.width;
    const scaleY = drawCanvas.value.height / rect.height;
    ctx.beginPath();
    ctx.moveTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
    drawCanvas.value.setPointerCapture(e.pointerId);
}

function drawMove(e) {
    if (!drawing.value) return;
    const rect = drawCanvas.value.getBoundingClientRect();
    const scaleX = drawCanvas.value.width / rect.width;
    const scaleY = drawCanvas.value.height / rect.height;
    ctx.lineTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
    ctx.stroke();
    updateSigPreview();
}

function stopDraw() {
    drawing.value = false;
    updateSigPreview();
    if (!placed.value && hasDrawn.value) placed.value = true;
}

function clearCanvas() {
    ctx?.clearRect(0, 0, 320, 120);
    hasDrawn.value = false;
    placed.value = false;
}

function updateSigPreview() {
    if (!drawCanvas.value || !sigPreviewCanvas.value) return;
    const pc = sigPreviewCanvas.value;
    pc.width = drawCanvas.value.width;
    pc.height = drawCanvas.value.height;
    pc.getContext('2d').drawImage(drawCanvas.value, 0, 0);
}

watch(mode, () => {
    if (mode.value === 'draw') nextTick(initCanvas);
    if (hasSignature.value) placed.value = true;
});

watch(typedName, () => { if (typedName.value.trim()) placed.value = true; });

function startSigDrag(e) {
    isDragging.value = true;
    const preview = sigEl.value?.closest('.pp-canvas-wrap');
    if (!preview) return;
    const rect = preview.getBoundingClientRect();
    dragOffset.x = e.clientX - rect.left - sigX.value * rect.width;
    dragOffset.y = e.clientY - rect.top - sigY.value * rect.height;

    const onMove = (ev) => {
        const r = preview.getBoundingClientRect();
        sigX.value = Math.max(0.05, Math.min(0.95, (ev.clientX - r.left - dragOffset.x) / r.width));
        sigY.value = Math.max(0.05, Math.min(0.95, (ev.clientY - r.top - dragOffset.y) / r.height));
    };
    const onUp = () => {
        isDragging.value = false;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
}

function startSigResize(e) {
    const startX = e.clientX;
    const startSize = sigSize.value;
    const onMove = (ev) => {
        sigSize.value = Math.max(50, Math.min(300, startSize + (ev.clientX - startX)));
    };
    const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
}

function onLoaded({ pageCount: pc }) {
    pageCount.value = pc;
}

function reset() {
    file.value = null;
    hasDrawn.value = false;
    placed.value = false;
    typedName.value = '';
    sigX.value = 0.6;
    sigY.value = 0.85;
}

async function run() {
    processing.value = true;
    try {
        let sigData;
        if (mode.value === 'draw') {
            sigData = drawCanvas.value.toDataURL('image/png');
        } else {
            const tc = document.createElement('canvas');
            tc.width = sigSize.value * 2;
            tc.height = Math.round(sigSize.value * 0.8);
            const tctx = tc.getContext('2d');
            tctx.font = `${Math.round(sigSize.value * 0.6)}px ${selectedFont.value}`;
            tctx.fillStyle = '#1a1a2e';
            tctx.textBaseline = 'middle';
            tctx.fillText(typedName.value, 10, tc.height / 2);
            sigData = tc.toDataURL('image/png');
        }

        const sigBytes = Uint8Array.from(atob(sigData.split(',')[1]), (c) => c.charCodeAt(0));
        const doc = await PDFDocument.load(await file.value.arrayBuffer());
        const sigImg = await doc.embedPng(sigBytes);

        const pIdx = Math.min(previewPage.value, doc.getPageCount()) - 1;
        const p = doc.getPage(pIdx);
        const { width, height } = p.getSize();

        const sigW = sigSize.value * (width / 500);
        const sigH = sigW * (sigImg.height / sigImg.width);
        const x = sigX.value * width - sigW / 2;
        const y = (1 - sigY.value) * height - sigH / 2;

        p.drawImage(sigImg, { x, y, width: sigW, height: sigH });
        emit('done', { data: await doc.save(), filename: file.value.name.replace('.pdf', '_signed.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; overflow: hidden; display: flex; flex-direction: column; }

.sign-workspace { flex: 1; display: flex; overflow: hidden; }

.sign-sidebar {
    width: 340px; min-width: 280px; border-right: 1px solid var(--border);
    padding: 16px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto;
}
.sign-file-info { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.sign-file-name { font-size: 13px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.sign-tabs { display: flex; gap: 2px; background: var(--surface-sunken); border-radius: 8px; padding: 2px; }
.sign-tab { flex: 1; padding: 6px 12px; font-size: 13px; font-weight: 500; border: none; border-radius: 6px; background: none; color: var(--ink-muted); cursor: pointer; }
.sign-tab.active { background: var(--surface-raised); color: var(--ink); box-shadow: 0 1px 2px var(--shadow-sm); }

.sign-draw-area { display: flex; flex-direction: column; gap: 6px; }
.sign-canvas {
    width: 100%; height: auto; border: 1px solid var(--border); border-radius: 8px;
    background: var(--surface); cursor: crosshair; touch-action: none;
}

.sign-type-area { display: flex; flex-direction: column; gap: 8px; }
.sign-type-input { font-size: 16px; }
.sign-font-picker { display: flex; flex-direction: column; gap: 4px; }
.sign-font-btn {
    padding: 8px 12px; font-size: 18px; border: 1px solid var(--border); border-radius: 6px;
    background: var(--surface); cursor: pointer; text-align: left; color: var(--ink);
}
.sign-font-btn.active { border-color: var(--brand); background: var(--brand-faint); }
.sign-font-btn:hover { border-color: var(--brand); }

.sign-options { display: flex; flex-direction: column; gap: 8px; }
.sign-size-row { display: flex; align-items: center; gap: 8px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); white-space: nowrap; }
.tool-range { flex: 1; }
.tool-range-val { font-size: 11px; color: var(--ink-muted); min-width: 40px; }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }

.sign-actions { margin-top: auto; }
.tool-btn { width: 100%; padding: 10px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }

.sign-preview { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 16px; overflow-y: auto; background: var(--surface-sunken); gap: 8px; }
.sign-hint { font-size: 12px; color: var(--ink-muted); margin: 0; }

.sign-draggable {
    position: absolute; z-index: 10; cursor: grab;
    border: 2px dashed var(--brand); border-radius: 4px; padding: 4px;
    background: rgba(255,255,255,0.7); user-select: none;
}
.sign-draggable.dragging { cursor: grabbing; border-style: solid; }
.sign-preview-img { width: 100%; height: auto; display: block; pointer-events: none; }
.sign-typed-preview { white-space: nowrap; color: #1a1a2e; pointer-events: none; line-height: 1.2; }

.sign-resize-handle {
    position: absolute; bottom: -4px; right: -4px; width: 12px; height: 12px;
    background: var(--brand); border-radius: 50%; cursor: nwse-resize;
}

@media (max-width: 700px) {
    .sign-workspace { flex-direction: column; }
    .sign-sidebar { width: 100%; border-right: none; border-bottom: 1px solid var(--border); }
}
</style>
