<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }}</span>
                <button class="tool-link" @click="file = null">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <label class="tool-label">{{ $t('Marketplace.pdf_sign') }}</label>
            <canvas ref="canvas" width="400" height="150" class="sign-canvas"
                @mousedown="startDraw" @mousemove="draw" @mouseup="stopDraw" @mouseleave="stopDraw"
                @touchstart.prevent="startDrawTouch" @touchmove.prevent="drawTouch" @touchend="stopDraw"
            ></canvas>
            <div class="tool-row">
                <button class="tool-link" @click="clearCanvas">{{ $t('Marketplace.pdf_clear') }}</button>
                <div class="tool-field">
                    <label class="tool-label">{{ $t('Marketplace.pdf_page') }}</label>
                    <input type="number" v-model.number="page" min="1" class="ah-input tool-input-sm" />
                </div>
            </div>
            <div class="tool-actions">
                <button class="tool-btn" :disabled="!drawn || processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_sign') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import { PDFDocument } from 'pdf-lib';

const emit = defineEmits(['done']);
const file = ref(null);
const canvas = ref(null);
const drawing = ref(false);
const drawn = ref(false);
const page = ref(1);
const processing = ref(false);

let ctx;
onMounted(() => { if (canvas.value) initCanvas(); });

function initCanvas() {
    ctx = canvas.value.getContext('2d');
    ctx.strokeStyle = '#1a1a2e';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
}

function startDraw(e) {
    drawing.value = true;
    drawn.value = true;
    if (!ctx) initCanvas();
    ctx.beginPath();
    ctx.moveTo(e.offsetX, e.offsetY);
}
function draw(e) { if (!drawing.value) return; ctx.lineTo(e.offsetX, e.offsetY); ctx.stroke(); }
function stopDraw() { drawing.value = false; }

function startDrawTouch(e) {
    const t = e.touches[0]; const r = canvas.value.getBoundingClientRect();
    startDraw({ offsetX: t.clientX - r.left, offsetY: t.clientY - r.top });
}
function drawTouch(e) {
    const t = e.touches[0]; const r = canvas.value.getBoundingClientRect();
    draw({ offsetX: t.clientX - r.left, offsetY: t.clientY - r.top });
}

function clearCanvas() { ctx?.clearRect(0, 0, 400, 150); drawn.value = false; }

async function run() {
    processing.value = true;
    try {
        const sigData = canvas.value.toDataURL('image/png');
        const sigBytes = Uint8Array.from(atob(sigData.split(',')[1]), (c) => c.charCodeAt(0));
        const doc = await PDFDocument.load(await file.value.arrayBuffer());
        const sigImg = await doc.embedPng(sigBytes);
        const p = doc.getPage(Math.min(page.value, doc.getPageCount()) - 1);
        const { width } = p.getSize();
        const sigW = 150;
        const sigH = sigW * (sigImg.height / sigImg.width);
        p.drawImage(sigImg, { x: width - sigW - 40, y: 40, width: sigW, height: sigH });
        emit('done', { data: await doc.save(), filename: file.value.name.replace('.pdf', '_signed.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; max-width: 640px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.tool-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.sign-canvas { border: 1px solid var(--border); border-radius: 8px; background: var(--surface); cursor: crosshair; max-width: 100%; touch-action: none; }
.tool-row { display: flex; align-items: center; gap: 16px; }
.tool-field { display: flex; align-items: center; gap: 6px; }
.tool-input-sm { width: 60px; font-size: 14px; }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 8px 20px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
