<template>
    <ToolAppShell title-key="DevTools.title" subtitle-key="DevTools.subtitle" :tools="TOOLS" :categories="categories" />
</template>

<script setup>
import { ToolAppShell } from '../shared';

const TOOLS = [];

const categories = [
    { key: 'format', label: 'DevTools.cat_format' },
    { key: 'encode', label: 'DevTools.cat_encode' },
    { key: 'generate', label: 'DevTools.cat_generate' },
    { key: 'test', label: 'DevTools.cat_test' },
    { key: 'reference', label: 'DevTools.cat_reference' },
];
</script>
