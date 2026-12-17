<template>
    <ToolAppShell title-key="ImageTools.title" subtitle-key="ImageTools.subtitle" :tools="TOOLS" :categories="categories" />
</template>

<script setup>
import { ToolAppShell } from '../shared';

const TOOLS = [];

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
