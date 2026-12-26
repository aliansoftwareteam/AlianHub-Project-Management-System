<template>
    <span class="pi" :class="[sizeClass, { 'pi--colored': colored }]">
        <ShellIcon :name="resolvedIcon" :size="iconPx" :stroke="strokeWidth" />
    </span>
</template>

<script setup>
import { computed } from 'vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';

const props = defineProps({
    icon: { type: String, default: 'extension' },
    size: { type: String, default: 'md', validator: (v) => ['xs', 'sm', 'md', 'lg', 'xl'].includes(v) },
    colored: { type: Boolean, default: false },
});

const ICON_MAP = {
    timer: 'time',
    schedule: 'schedule',
    bar_chart: 'barChart',
    trending_down: 'trendDown',
    chat: 'chat',
    code: 'codeIcon',
    receipt: 'receiptIcon',
    extension: 'extension',
    av_timer: 'avTimer',
    draw: 'drawIcon',
    swap_horiz: 'swapHoriz',
    widgets: 'widgets',
    settings: 'settings',
    home: 'home',
    layers: 'layers',
    inbox: 'inbox',
    star: 'star',
    link: 'link',
    lock: 'lock',
    globe: 'globe',
    mail: 'mail',
    eye: 'eye',
    users: 'users',
    book: 'book',
    target: 'target',
    alert: 'alert',
    flag: 'flag',
    bell: 'bell',
    edit: 'edit',
    search: 'search',
    file: 'file',
    file_pdf: 'filePdf',
    pdf_tools: 'pdfTools',
    image_tools: 'imageTools',
    dev_tools: 'devTools',
    text_tools: 'textTools',
    data_tools: 'dataTools',
    calendar: 'calendar',
    monitor: 'monitor',
};

const SIZE_CONFIG = {
    xs: { px: 14, stroke: 1.75 },
    sm: { px: 16, stroke: 1.75 },
    md: { px: 20, stroke: 1.5 },
    lg: { px: 28, stroke: 1.25 },
    xl: { px: 40, stroke: 1 },
};

const resolvedIcon = computed(() => ICON_MAP[props.icon] || ICON_MAP.extension);
const sizeClass = computed(() => `pi--${props.size}`);
const iconPx = computed(() => SIZE_CONFIG[props.size].px);
const strokeWidth = computed(() => SIZE_CONFIG[props.size].stroke);
</script>

<style scoped>
.pi {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    border-radius: 8px;
    color: var(--ink-2);
    background: var(--surface);
}
.pi--colored {
    color: var(--brand);
    background: var(--brand-tint);
}

.pi--xs { width: 24px; height: 24px; border-radius: 6px; }
.pi--sm { width: 28px; height: 28px; border-radius: 6px; }
.pi--md { width: 36px; height: 36px; }
.pi--lg { width: 48px; height: 48px; border-radius: 10px; }
.pi--xl { width: 64px; height: 64px; border-radius: 14px; }
</style>
