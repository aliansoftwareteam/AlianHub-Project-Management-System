<template>
    <div class="pdf-app">
        <div v-if="!activeTool" class="pdf-home">
            <div class="pdf-header">
                <h1 class="pdf-title">{{ $t('Marketplace.plugin_pdf_tools') }}</h1>
                <p class="pdf-subtitle">{{ $t('Marketplace.pdf_subtitle') }}</p>
                <span class="pdf-local-badge">
                    <ShellIcon name="lock" :size="12" />
                    {{ $t('Marketplace.pdf_all_local') }}
                </span>
            </div>
            <div v-for="cat in categories" :key="cat.key" class="pdf-category">
                <h2 class="pdf-cat-title">{{ $t(cat.label) }}</h2>
                <div class="pdf-tool-grid">
                    <button
                        v-for="tool in cat.tools"
                        :key="tool.id"
                        class="pdf-tool-card"
                        @click="activeTool = tool.id"
                    >
                        <span class="pdf-tool-icon">{{ tool.emoji }}</span>
                        <span class="pdf-tool-name">{{ $t(tool.name) }}</span>
                        <span class="pdf-tool-desc">{{ $t(tool.desc) }}</span>
                    </button>
                </div>
            </div>
        </div>

        <div v-else class="pdf-workspace">
            <div class="pdf-ws-topbar">
                <button class="pdf-ws-back" @click="resetTool">
                    <ShellIcon name="arrowLeft" :size="16" />
                </button>
                <h2 class="pdf-ws-title">{{ $t(activeToolMeta.name) }}</h2>
            </div>
            <component
                :is="activeComponent"
                @done="handleResult"
                @back="resetTool"
            />
        </div>
    </div>
</template>

<script setup>
import { ref, computed, shallowRef, watch } from 'vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';

const activeTool = ref(null);
const activeComponent = shallowRef(null);

const TOOLS = [
    { id: 'merge', name: 'Marketplace.pdf_merge', desc: 'Marketplace.pdf_merge_desc', emoji: '📎', category: 'organize', component: () => import('./tools/MergeTool.vue') },
    { id: 'split', name: 'Marketplace.pdf_split', desc: 'Marketplace.pdf_split_desc', emoji: '✂️', category: 'organize', component: () => import('./tools/SplitTool.vue') },
    { id: 'extract', name: 'Marketplace.pdf_extract', desc: 'Marketplace.pdf_extract_desc', emoji: '📄', category: 'organize', component: () => import('./tools/ExtractTool.vue') },
    { id: 'delete', name: 'Marketplace.pdf_delete', desc: 'Marketplace.pdf_delete_desc', emoji: '🗑️', category: 'organize', component: () => import('./tools/DeleteTool.vue') },
    { id: 'rotate', name: 'Marketplace.pdf_rotate', desc: 'Marketplace.pdf_rotate_desc', emoji: '🔄', category: 'organize', component: () => import('./tools/RotateTool.vue') },
    { id: 'reorder', name: 'Marketplace.pdf_reorder', desc: 'Marketplace.pdf_reorder_desc', emoji: '↕️', category: 'organize', component: () => import('./tools/ReorderTool.vue') },
    { id: 'compress', name: 'Marketplace.pdf_compress', desc: 'Marketplace.pdf_compress_desc', emoji: '📦', category: 'optimize', component: () => import('./tools/CompressTool.vue') },
    { id: 'to-images', name: 'Marketplace.pdf_to_images', desc: 'Marketplace.pdf_to_images_desc', emoji: '🖼️', category: 'convert', component: () => import('./tools/ToImagesTool.vue') },
    { id: 'images-to-pdf', name: 'Marketplace.pdf_images_to_pdf', desc: 'Marketplace.pdf_images_to_pdf_desc', emoji: '📸', category: 'convert', component: () => import('./tools/ImagesToPdfTool.vue') },
    { id: 'to-text', name: 'Marketplace.pdf_to_text', desc: 'Marketplace.pdf_to_text_desc', emoji: '📝', category: 'convert', component: () => import('./tools/ToTextTool.vue') },
    { id: 'watermark', name: 'Marketplace.pdf_watermark', desc: 'Marketplace.pdf_watermark_desc', emoji: '💧', category: 'edit', component: () => import('./tools/WatermarkTool.vue') },
    { id: 'page-numbers', name: 'Marketplace.pdf_page_numbers', desc: 'Marketplace.pdf_page_numbers_desc', emoji: '#️⃣', category: 'edit', component: () => import('./tools/PageNumbersTool.vue') },
    { id: 'protect', name: 'Marketplace.pdf_protect', desc: 'Marketplace.pdf_protect_desc', emoji: '🔒', category: 'security', component: () => import('./tools/ProtectTool.vue') },
    { id: 'unlock', name: 'Marketplace.pdf_unlock', desc: 'Marketplace.pdf_unlock_desc', emoji: '🔓', category: 'security', component: () => import('./tools/UnlockTool.vue') },
    { id: 'sign', name: 'Marketplace.pdf_sign', desc: 'Marketplace.pdf_sign_desc', emoji: '✍️', category: 'edit', component: () => import('./tools/SignTool.vue') },
    { id: 'viewer', name: 'Marketplace.pdf_viewer', desc: 'Marketplace.pdf_viewer_desc', emoji: '👁️', category: 'view', component: () => import('./tools/ViewerTool.vue') },
];

const categories = [
    { key: 'organize', label: 'Marketplace.pdf_cat_organize', tools: TOOLS.filter((t) => t.category === 'organize') },
    { key: 'convert', label: 'Marketplace.pdf_cat_convert', tools: TOOLS.filter((t) => t.category === 'convert') },
    { key: 'edit', label: 'Marketplace.pdf_cat_edit', tools: TOOLS.filter((t) => t.category === 'edit') },
    { key: 'security', label: 'Marketplace.pdf_cat_security', tools: TOOLS.filter((t) => t.category === 'security') },
    { key: 'optimize', label: 'Marketplace.pdf_cat_optimize', tools: TOOLS.filter((t) => t.category === 'optimize') },
    { key: 'view', label: 'Marketplace.pdf_cat_view', tools: TOOLS.filter((t) => t.category === 'view') },
];

const activeToolMeta = computed(() => TOOLS.find((t) => t.id === activeTool.value));

watch(activeTool, async (id) => {
    if (!id) { activeComponent.value = null; return; }
    const tool = TOOLS.find((t) => t.id === id);
    if (tool) {
        const mod = await tool.component();
        activeComponent.value = mod.default;
    }
});

function resetTool() {
    activeTool.value = null;
}

function handleResult({ data, filename }) {
    const blob = new Blob([data], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'result.pdf';
    a.click();
    URL.revokeObjectURL(url);
}
</script>

<style scoped>
.pdf-app { height: 100%; display: flex; flex-direction: column; overflow: hidden; }

.pdf-home { flex: 1; overflow-y: auto; padding: 32px; max-width: 960px; margin: 0 auto; width: 100%; }
.pdf-header { margin-bottom: 32px; }
.pdf-title { font-size: 24px; font-weight: 700; color: var(--ink); margin: 0 0 4px; }
.pdf-subtitle { font-size: 14px; color: var(--ink-muted); margin: 0 0 12px; }
.pdf-local-badge { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--success); background: var(--success-faint); padding: 4px 10px; border-radius: 12px; }

.pdf-category { margin-bottom: 28px; }
.pdf-cat-title { font-size: 13px; font-weight: 600; color: var(--ink-muted); text-transform: uppercase; letter-spacing: 0.5px; margin: 0 0 12px; }
.pdf-tool-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }

.pdf-tool-card {
    display: flex; flex-direction: column; gap: 4px;
    padding: 16px; border-radius: 10px; border: 1px solid var(--border);
    background: var(--surface-raised); cursor: pointer; text-align: left;
    transition: border-color 0.15s, box-shadow 0.15s;
}
.pdf-tool-card:hover { border-color: var(--brand); box-shadow: 0 2px 8px var(--shadow-sm); }
.pdf-tool-icon { font-size: 20px; margin-bottom: 4px; }
.pdf-tool-name { font-size: 14px; font-weight: 600; color: var(--ink); }
.pdf-tool-desc { font-size: 12px; color: var(--ink-muted); line-height: 1.4; }

.pdf-workspace { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
.pdf-ws-topbar { display: flex; align-items: center; gap: 12px; padding: 12px 24px; border-bottom: 1px solid var(--border); }
.pdf-ws-back { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: none; border-radius: 8px; background: var(--surface-raised); cursor: pointer; color: var(--ink-muted); }
.pdf-ws-back:hover { background: var(--border); }
.pdf-ws-title { font-size: 16px; font-weight: 600; color: var(--ink); margin: 0; }

@media (max-width: 600px) {
    .pdf-home { padding: 16px; }
    .pdf-tool-grid { grid-template-columns: 1fr; }
}
</style>
