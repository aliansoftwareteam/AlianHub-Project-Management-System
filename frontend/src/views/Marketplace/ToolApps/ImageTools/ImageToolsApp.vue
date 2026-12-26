<template>
    <ToolAppShell title-key="ImageTools.title" subtitle-key="ImageTools.subtitle" default-mime="image/png" :tools="TOOLS" :categories="categories" />
</template>

<script setup>
import { ToolAppShell } from '../shared';
import './imageTools.css';

const tool = (id, icon, category, keywords, component) => ({ id, name: `ImageTools.tool_${id}`, desc: `ImageTools.tool_${id}_desc`, icon, category, keywords, component });

const TOOLS = [
    tool('compress', '🗜️', 'optimize', ['size', 'quality', 'jpeg', 'webp', 'smaller'], () => import('./tools/CompressTool.vue')),
    tool('batch', '📚', 'optimize', ['bulk', 'many', 'zip', 'resize', 'convert'], () => import('./tools/BatchTool.vue')),
    tool('convert', '🔁', 'convert', ['png', 'jpeg', 'jpg', 'webp', 'avif', 'format'], () => import('./tools/ConvertTool.vue')),
    tool('base64', '🔤', 'convert', ['data url', 'encode', 'decode', 'embed'], () => import('./tools/Base64Tool.vue')),
    tool('resize', '📐', 'edit', ['scale', 'dimensions', 'width', 'height', 'percent'], () => import('./tools/ResizeTool.vue')),
    tool('crop', '✂️', 'edit', ['trim', 'ratio', 'circle', 'square'], () => import('./tools/CropTool.vue')),
    tool('rotate', '🔄', 'edit', ['flip', 'mirror', 'turn', 'angle'], () => import('./tools/RotateTool.vue')),
    tool('watermark', '💧', 'edit', ['logo', 'stamp', 'copyright', 'tile'], () => import('./tools/WatermarkTool.vue')),
    tool('filters', '🎚️', 'effects', ['brightness', 'contrast', 'saturation', 'grayscale', 'sepia', 'invert', 'sharpen'], () => import('./tools/FiltersTool.vue')),
    tool('blur', '🌫️', 'effects', ['pixelate', 'hide', 'censor', 'redact', 'face'], () => import('./tools/BlurTool.vue')),
    tool('border', '🖼️', 'effects', ['frame', 'padding', 'rounded', 'corners'], () => import('./tools/BorderTool.vue')),
    tool('combine', '➕', 'compose', ['merge', 'stitch', 'join', 'collage'], () => import('./tools/CombineTool.vue')),
    tool('split', '🔲', 'compose', ['grid', 'tiles', 'slice', 'cut'], () => import('./tools/SplitTool.vue')),
    tool('metadata', 'ℹ️', 'inspect', ['exif', 'gps', 'camera', 'location'], () => import('./tools/MetadataTool.vue')),
    tool('strip', '🧹', 'inspect', ['exif', 'gps', 'privacy', 'remove', 'clean'], () => import('./tools/StripTool.vue')),
    tool('palette', '🎨', 'inspect', ['colours', 'colors', 'hex', 'rgb', 'dominant'], () => import('./tools/PaletteTool.vue')),
    tool('compare', '🔍', 'inspect', ['difference', 'diff', 'before', 'after', 'slider'], () => import('./tools/CompareTool.vue')),
    tool('favicon', '⭐', 'create', ['ico', 'icon', 'apple', 'android', 'manifest'], () => import('./tools/FaviconTool.vue')),
    tool('frame', '🖥️', 'create', ['screenshot', 'browser', 'window', 'mockup', 'shadow'], () => import('./tools/FrameTool.vue')),
    tool('text', '💬', 'create', ['caption', 'meme', 'title', 'words'], () => import('./tools/TextTool.vue')),
];

const categories = [
    { key: 'optimize', label: 'ImageTools.cat_optimize' },
    { key: 'convert', label: 'ImageTools.cat_convert' },
    { key: 'edit', label: 'ImageTools.cat_edit' },
    { key: 'effects', label: 'ImageTools.cat_effects' },
    { key: 'compose', label: 'ImageTools.cat_compose' },
    { key: 'inspect', label: 'ImageTools.cat_inspect' },
    { key: 'create', label: 'ImageTools.cat_create' },
];
</script>
