<template>
    <ToolAppShell title-key="TextTools.title" subtitle-key="TextTools.subtitle" :tools="TOOLS" :categories="categories" />
</template>

<script setup>
import { ToolAppShell } from '../shared';

const TOOLS = [];

const categories = [
    { key: 'count', label: 'TextTools.cat_count' },
    { key: 'transform', label: 'TextTools.cat_transform' },
    { key: 'compare', label: 'TextTools.cat_compare' },
    { key: 'extract', label: 'TextTools.cat_extract' },
    { key: 'generate', label: 'TextTools.cat_generate' },
];
</script>
