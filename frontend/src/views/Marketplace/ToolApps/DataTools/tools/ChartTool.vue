<template>
    <div class="dtk-tool">
        <DataInput v-model="text" v-model:delimiter="delimiter" v-model:header="header" v-model:file-name="fileName" />
        <template v-if="table.header.length">
            <div class="dtk-row">
                <label class="ah-field">
                    <span class="ah-field__label">{{ $t('DataTools.chart_type') }}</span>
                    <select v-model="type" class="ah-input" data-test="chart-type">
                        <option value="bar">{{ $t('DataTools.chart_bar') }}</option>
                        <option value="line">{{ $t('DataTools.chart_line') }}</option>
                        <option value="pie">{{ $t('DataTools.chart_pie') }}</option>
                    </select>
                </label>
                <label class="ah-field">
                    <span class="ah-field__label">{{ $t('DataTools.chart_labels') }}</span>
                    <select v-model.number="labelColumn" class="ah-input" data-test="chart-label">
                        <option v-for="(name, index) in table.header" :key="index" :value="index">{{ name }}</option>
                    </select>
                </label>
                <label class="ah-field">
                    <span class="ah-field__label">{{ $t('DataTools.chart_values') }}</span>
                    <select v-model.number="valueColumn" class="ah-input" data-test="chart-value">
                        <option v-for="(name, index) in table.header" :key="index" :value="index">{{ name }}</option>
                    </select>
                </label>
                <label class="ah-field">
                    <span class="ah-field__label">{{ $t('DataTools.chart_combine') }}</span>
                    <select v-model="how" class="ah-input">
                        <option value="sum">{{ $t('DataTools.combine_sum') }}</option>
                        <option value="avg">{{ $t('DataTools.combine_avg') }}</option>
                        <option value="count">{{ $t('DataTools.combine_count') }}</option>
                    </select>
                </label>
            </div>
            <p v-if="data.capped" class="dtk-warn">{{ $t('DataTools.chart_capped', { count: MAX_GROUPS }) }}</p>
            <p v-if="!data.points.length" class="dtk-note">{{ $t('DataTools.chart_empty') }}</p>
            <template v-else>
                <div class="dtk-chart">
                    <svg ref="svg" xmlns="http://www.w3.org/2000/svg" :viewBox="`0 0 ${W} ${H}`" :width="W" :height="H" role="img" :aria-label="title" data-test="chart-svg">
                        <rect x="0" y="0" :width="W" :height="H" :style="{ fill: 'var(--surface)' }" />
                        <text :x="W / 2" y="22" text-anchor="middle" font-size="14" font-weight="600" :style="{ fill: 'var(--ink)' }">{{ title }}</text>
                        <template v-if="type === 'pie'">
                            <path v-for="slice in pie" :key="slice.label" :d="slice.path" :style="{ fill: slice.colour, stroke: 'var(--surface)' }" stroke-width="1"><title>{{ slice.label }}: {{ formatValue(slice.value) }}</title></path>
                            <g v-for="(slice, index) in pie" :key="`l-${slice.label}`" :transform="`translate(${W - 210}, ${50 + index * 18})`">
                                <rect width="10" height="10" :style="{ fill: slice.colour }" />
                                <text x="16" y="9" font-size="11" :style="{ fill: 'var(--ink)' }">{{ legend(slice) }}</text>
                            </g>
                        </template>
                        <template v-else>
                            <g v-for="tick in axis.ticks" :key="tick.value">
                                <line :x1="PAD" :x2="W - PAD" :y1="tick.y" :y2="tick.y" :style="{ stroke: 'var(--hairline)' }" />
                                <text :x="PAD - 6" :y="tick.y + 4" text-anchor="end" font-size="10" :style="{ fill: 'var(--ink-2)' }">{{ formatValue(tick.value) }}</text>
                            </g>
                            <line :x1="PAD" :x2="W - PAD" :y1="axis.zero" :y2="axis.zero" :style="{ stroke: 'var(--border)' }" />
                            <template v-if="type === 'bar'">
                                <rect v-for="bar in bars.bars" :key="bar.label" :x="bar.x" :y="bar.y" :width="bar.width" :height="bar.height" :style="{ fill: 'var(--brand)' }"><title>{{ bar.label }}: {{ formatValue(bar.value) }}</title></rect>
                            </template>
                            <template v-else>
                                <path :d="line.path" fill="none" stroke-width="2" :style="{ stroke: 'var(--brand)' }" />
                                <circle v-for="dot in line.dots" :key="dot.label" :cx="dot.x" :cy="dot.y" r="3" :style="{ fill: 'var(--brand)' }"><title>{{ dot.label }}: {{ formatValue(dot.value) }}</title></circle>
                            </template>
                            <text
                                v-for="mark in xLabels"
                                :key="`x-${mark.label}`"
                                :x="mark.x"
                                :y="H - PAD + 14"
                                font-size="10"
                                :text-anchor="data.points.length > 8 ? 'end' : 'middle'"
                                :transform="data.points.length > 8 ? `rotate(-35 ${mark.x} ${H - PAD + 14})` : undefined"
                                :style="{ fill: 'var(--ink-2)' }"
                            >{{ short(mark.label) }}</text>
                        </template>
                    </svg>
                </div>
                <div class="dtk-actions">
                    <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="tool-download" @click="downloadPng">{{ $t('DataTools.download_png') }}</button>
                    <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="downloadSvg">{{ $t('DataTools.download_svg') }}</button>
                </div>
            </template>
        </template>
    </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import DataInput from '../parts/DataInput.vue';
import { parseCsv, splitTable } from '../lib/csv';
import { aggregate, barLayout, lineLayout, pieLayout, formatValue, MAX_GROUPS } from '../lib/chart';
import { baseName } from '../lib/io';

const emit = defineEmits(['done']);
const W = 720;
const H = 380;
const PAD = 56;
const text = ref('');
const fileName = ref('');
const delimiter = ref('auto');
const header = ref(true);
const type = ref('bar');
const labelColumn = ref(0);
const valueColumn = ref(1);
const how = ref('sum');
const svg = ref(null);

const parsed = computed(() => parseCsv(text.value, { delimiter: delimiter.value }));
const table = computed(() => splitTable(parsed.value.rows, header.value));

watch(() => table.value.header.length, (width) => {
    if (labelColumn.value >= width) labelColumn.value = 0;
    if (valueColumn.value >= width) valueColumn.value = Math.min(1, Math.max(0, width - 1));
});

const data = computed(() => aggregate(table.value.body, labelColumn.value, valueColumn.value, how.value));
const title = computed(() => `${table.value.header[valueColumn.value] ?? ''} / ${table.value.header[labelColumn.value] ?? ''}`);
const bars = computed(() => barLayout(data.value.points, { width: W, height: H, pad: PAD }));
const line = computed(() => lineLayout(data.value.points, { width: W, height: H, pad: PAD }));
const axis = computed(() => (type.value === 'line' ? line.value : bars.value));
const pie = computed(() => pieLayout(data.value.points, { cx: (W - 220) / 2 + 10, cy: H / 2 + 12, r: 140 }));
const xLabels = computed(() => (type.value === 'line' ? line.value.dots.map((dot) => ({ label: dot.label, x: dot.x })) : bars.value.bars.map((bar) => ({ label: bar.label, x: bar.cx }))));

const short = (label) => (label.length > 16 ? `${label.slice(0, 15)}…` : label);
const legend = (slice) => `${short(slice.label)} (${Math.round(slice.share * 1000) / 10}%)`;

/* A saved chart has no stylesheet, so each token is written in as the colour it shows now. */
function standaloneSvg() {
    const styles = getComputedStyle(svg.value);
    return new XMLSerializer().serializeToString(svg.value).replace(/var\((--[\w-]+)\)/g, (match, name) => styles.getPropertyValue(name).trim() || match);
}

function downloadSvg() {
    emit('done', { data: standaloneSvg(), filename: `${baseName(fileName.value, 'chart')}-chart.svg`, type: 'image/svg+xml' });
}

async function downloadPng() {
    const url = URL.createObjectURL(new Blob([standaloneSvg()], { type: 'image/svg+xml' }));
    try {
        const image = new Image();
        await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
        const canvas = document.createElement('canvas');
        canvas.width = W * 2;
        canvas.height = H * 2;
        const ctx = canvas.getContext('2d');
        ctx.scale(2, 2);
        ctx.drawImage(image, 0, 0, W, H);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        emit('done', { data: blob, filename: `${baseName(fileName.value, 'chart')}-chart.png`, type: 'image/png' });
    } finally {
        URL.revokeObjectURL(url);
    }
}
</script>

<style scoped>
.dtk-chart { overflow: auto; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
.dtk-chart svg { display: block; max-width: 100%; height: auto; }
</style>
