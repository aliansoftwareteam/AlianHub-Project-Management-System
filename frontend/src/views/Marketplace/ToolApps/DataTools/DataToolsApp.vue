<template>
    <ToolAppShell title-key="DataTools.title" subtitle-key="DataTools.subtitle" :tools="TOOLS" :categories="categories" />
</template>

<script setup>
import { ToolAppShell } from '../shared';

const TOOLS = [];

const categories = [
    { key: 'view', label: 'DataTools.cat_view' },
    { key: 'convert', label: 'DataTools.cat_convert' },
    { key: 'clean', label: 'DataTools.cat_clean' },
    { key: 'analyze', label: 'DataTools.cat_analyze' },
    { key: 'generate', label: 'DataTools.cat_generate' },
];
</script>
