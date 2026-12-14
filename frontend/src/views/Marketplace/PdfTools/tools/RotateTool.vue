<template>
    <div class="tool-body">
        <FileDropZone v-if="!file" accept=".pdf" @files="f => file = f[0]" />
        <template v-else>
            <div class="tool-file-info">
                <span>{{ file.name }} — {{ pageCount }} {{ $t('Marketplace.pdf_pages') }}</span>
                <button class="tool-link" @click="file = null; rotations = {}">{{ $t('Marketplace.pdf_clear') }}</button>
            </div>
            <div class="rotate-hint">{{ $t('Marketplace.pdf_click_rotate_buttons') }}</div>
            <div class="rotate-bulk">
                <button class="tool-link" @click="rotateAll(90)">{{ $t('Marketplace.pdf_rotate_all_right') }}</button>
                <button class="tool-link" @click="rotateAll(-90)">{{ $t('Marketplace.pdf_rotate_all_left') }}</button>
            </div>
            <PageThumbnailGrid ref="grid" :file="file" @loaded="onLoaded">
                <template #page-actions="{ page }">
                    <div class="rotate-btns">
                        <button class="rotate-btn" @click.stop="rotatePage(page.num, -90)" :title="$t('Marketplace.pdf_rotate_left')">
                            <svg width="14" height="14" viewBox="0 0 16 16"><path d="M2 8a6 6 0 0111.3-2.8M2 2v4h4" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        </button>
                        <button class="rotate-btn" @click.stop="rotatePage(page.num, 90)" :title="$t('Marketplace.pdf_rotate_right')">
                            <svg width="14" height="14" viewBox="0 0 16 16"><path d="M14 8A6 6 0 002.7 5.2M14 2v4h-4" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        </button>
                    </div>
                </template>
            </PageThumbnailGrid>
            <div class="tool-actions">
                <button class="tool-btn" :disabled="!hasRotations || processing" @click="run">
                    {{ processing ? $t('Marketplace.pdf_processing') : $t('Marketplace.pdf_rotate') }}
                </button>
            </div>
        </template>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import FileDropZone from '../FileDropZone.vue';
import PageThumbnailGrid from '../PageThumbnailGrid.vue';
import { PDFDocument, degrees } from 'pdf-lib';

const emit = defineEmits(['done']);
const file = ref(null);
const pageCount = ref(0);
const rotations = ref({});
const grid = ref(null);
const processing = ref(false);

const hasRotations = computed(() => Object.values(rotations.value).some(r => r !== 0));

function onLoaded({ pageCount: pc }) { pageCount.value = pc; }

function rotatePage(num, deg) {
    rotations.value[num] = ((rotations.value[num] || 0) + deg) % 360;
    if (rotations.value[num] < 0) rotations.value[num] += 360;
    grid.value?.setRotation(num, deg);
}

function rotateAll(deg) {
    for (let i = 1; i <= pageCount.value; i++) rotatePage(i, deg);
}

async function run() {
    processing.value = true;
    try {
        const doc = await PDFDocument.load(await file.value.arrayBuffer());
        for (const [pageNum, angle] of Object.entries(rotations.value)) {
            if (!angle) continue;
            const p = doc.getPage(Number(pageNum) - 1);
            const current = p.getRotation().angle;
            p.setRotation(degrees(current + angle));
        }
        const data = await doc.save();
        emit('done', { data, filename: file.value.name.replace('.pdf', '_rotated.pdf') });
    } finally { processing.value = false; }
}
</script>

<style scoped>
.tool-body { flex: 1; padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
.tool-file-info { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; font-size: 13px; color: var(--ink); }
.tool-link { border: none; background: none; color: var(--brand); cursor: pointer; font-size: 13px; }
.rotate-hint { font-size: 12px; color: var(--ink-muted); }
.rotate-bulk { display: flex; gap: 12px; }
.rotate-btns { display: flex; gap: 2px; }
.rotate-btn {
    display: flex; align-items: center; justify-content: center;
    width: 24px; height: 24px; border: 1px solid var(--border); border-radius: 4px;
    background: var(--surface); cursor: pointer; color: var(--ink-muted);
}
.rotate-btn:hover { border-color: var(--brand); color: var(--brand); background: var(--brand-faint); }
.tool-actions { display: flex; gap: 8px; }
.tool-btn { padding: 10px 24px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; cursor: pointer; background: var(--brand); color: var(--on-brand); }
.tool-btn:disabled { opacity: 0.6; cursor: not-allowed; }
</style>
