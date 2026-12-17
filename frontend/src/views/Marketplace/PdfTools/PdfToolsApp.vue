<template>
    <ToolAppShell
        title-key="Marketplace.plugin_pdf_tools"
        subtitle-key="Marketplace.pdf_subtitle"
        local-label="Marketplace.pdf_all_local"
        default-mime="application/pdf"
        :tools="TOOLS"
        :categories="categories"
    />
</template>

<script setup>
import ToolAppShell from '../ToolApps/shared/ToolAppShell.vue';

const TOOLS = [
    { id: 'merge', name: 'Marketplace.pdf_merge', desc: 'Marketplace.pdf_merge_desc', icon: '📎', category: 'organize', component: () => import('./tools/MergeTool.vue') },
    { id: 'split', name: 'Marketplace.pdf_split', desc: 'Marketplace.pdf_split_desc', icon: '✂️', category: 'organize', component: () => import('./tools/SplitTool.vue') },
    { id: 'extract', name: 'Marketplace.pdf_extract', desc: 'Marketplace.pdf_extract_desc', icon: '📄', category: 'organize', component: () => import('./tools/ExtractTool.vue') },
    { id: 'delete', name: 'Marketplace.pdf_delete', desc: 'Marketplace.pdf_delete_desc', icon: '🗑️', category: 'organize', component: () => import('./tools/DeleteTool.vue') },
    { id: 'rotate', name: 'Marketplace.pdf_rotate', desc: 'Marketplace.pdf_rotate_desc', icon: '🔄', category: 'organize', component: () => import('./tools/RotateTool.vue') },
    { id: 'reorder', name: 'Marketplace.pdf_reorder', desc: 'Marketplace.pdf_reorder_desc', icon: '↕️', category: 'organize', component: () => import('./tools/ReorderTool.vue') },
    { id: 'compress', name: 'Marketplace.pdf_compress', desc: 'Marketplace.pdf_compress_desc', icon: '📦', category: 'optimize', component: () => import('./tools/CompressTool.vue') },
    { id: 'to-images', name: 'Marketplace.pdf_to_images', desc: 'Marketplace.pdf_to_images_desc', icon: '🖼️', category: 'convert', component: () => import('./tools/ToImagesTool.vue') },
    { id: 'images-to-pdf', name: 'Marketplace.pdf_images_to_pdf', desc: 'Marketplace.pdf_images_to_pdf_desc', icon: '📸', category: 'convert', component: () => import('./tools/ImagesToPdfTool.vue') },
    { id: 'to-text', name: 'Marketplace.pdf_to_text', desc: 'Marketplace.pdf_to_text_desc', icon: '📝', category: 'convert', component: () => import('./tools/ToTextTool.vue') },
    { id: 'watermark', name: 'Marketplace.pdf_watermark', desc: 'Marketplace.pdf_watermark_desc', icon: '💧', category: 'edit', component: () => import('./tools/WatermarkTool.vue') },
    { id: 'page-numbers', name: 'Marketplace.pdf_page_numbers', desc: 'Marketplace.pdf_page_numbers_desc', icon: '#️⃣', category: 'edit', component: () => import('./tools/PageNumbersTool.vue') },
    { id: 'protect', name: 'Marketplace.pdf_protect', desc: 'Marketplace.pdf_protect_desc', icon: '🔒', category: 'security', component: () => import('./tools/ProtectTool.vue') },
    { id: 'unlock', name: 'Marketplace.pdf_unlock', desc: 'Marketplace.pdf_unlock_desc', icon: '🔓', category: 'security', component: () => import('./tools/UnlockTool.vue') },
    { id: 'sign', name: 'Marketplace.pdf_sign', desc: 'Marketplace.pdf_sign_desc', icon: '✍️', category: 'edit', component: () => import('./tools/SignTool.vue') },
    { id: 'viewer', name: 'Marketplace.pdf_viewer', desc: 'Marketplace.pdf_viewer_desc', icon: '👁️', category: 'view', component: () => import('./tools/ViewerTool.vue') },
];

const categories = [
    { key: 'organize', label: 'Marketplace.pdf_cat_organize' },
    { key: 'convert', label: 'Marketplace.pdf_cat_convert' },
    { key: 'edit', label: 'Marketplace.pdf_cat_edit' },
    { key: 'security', label: 'Marketplace.pdf_cat_security' },
    { key: 'optimize', label: 'Marketplace.pdf_cat_optimize' },
    { key: 'view', label: 'Marketplace.pdf_cat_view' },
];
</script>
