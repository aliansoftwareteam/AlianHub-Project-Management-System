<template>
    <ToolAppShell title-key="TextTools.title" subtitle-key="TextTools.subtitle" :tools="TOOLS" :categories="categories" default-mime="text/plain" />
</template>

<script setup>
import { ToolAppShell } from '../shared';
import './textTools.css';

const TOOLS = [
    { id: 'counter', name: 'TextTools.counter_name', desc: 'TextTools.counter_desc', icon: '🔢', category: 'count', keywords: ['word count', 'characters', 'reading time'], component: () => import('./tools/CounterTool.vue') },
    { id: 'case', name: 'TextTools.case_name', desc: 'TextTools.case_desc', icon: 'Aa', category: 'transform', keywords: ['uppercase', 'lowercase', 'camel', 'snake', 'kebab'], component: () => import('./tools/CaseTool.vue') },
    { id: 'replace', name: 'TextTools.replace_name', desc: 'TextTools.replace_desc', icon: '🔁', category: 'transform', keywords: ['find', 'regex', 'search'], component: () => import('./tools/ReplaceTool.vue') },
    { id: 'lines', name: 'TextTools.lines_name', desc: 'TextTools.lines_desc', icon: '☰', category: 'transform', keywords: ['sort', 'dedupe', 'duplicates', 'shuffle', 'reverse'], component: () => import('./tools/LinesTool.vue') },
    { id: 'slug', name: 'TextTools.slug_name', desc: 'TextTools.slug_desc', icon: '🔗', category: 'transform', keywords: ['url', 'permalink'], component: () => import('./tools/SlugTool.vue') },
    { id: 'redact', name: 'TextTools.redact_name', desc: 'TextTools.redact_desc', icon: '▮', category: 'transform', keywords: ['mask', 'hide', 'privacy', 'email', 'phone'], component: () => import('./tools/RedactTool.vue') },
    { id: 'markdown', name: 'TextTools.markdown_name', desc: 'TextTools.markdown_desc', icon: 'M↓', category: 'transform', keywords: ['html', 'preview', 'md'], component: () => import('./tools/MarkdownTool.vue') },
    { id: 'diff', name: 'TextTools.diff_name', desc: 'TextTools.diff_desc', icon: '⇆', category: 'compare', keywords: ['compare', 'difference', 'changes'], component: () => import('./tools/DiffTool.vue') },
    { id: 'extract', name: 'TextTools.extract_name', desc: 'TextTools.extract_desc', icon: '🔍', category: 'extract', keywords: ['email', 'url', 'links', 'numbers', 'hashtags', 'mentions'], component: () => import('./tools/ExtractTool.vue') },
    { id: 'strip-html', name: 'TextTools.strip_name', desc: 'TextTools.strip_desc', icon: '</>', category: 'extract', keywords: ['html', 'plain text', 'tags'], component: () => import('./tools/StripHtmlTool.vue') },
    { id: 'lorem', name: 'TextTools.lorem_name', desc: 'TextTools.lorem_desc', icon: '¶', category: 'generate', keywords: ['placeholder', 'dummy text', 'lorem ipsum'], component: () => import('./tools/LoremTool.vue') },
    { id: 'fancy', name: 'TextTools.fancy_name', desc: 'TextTools.fancy_desc', icon: '𝓕', category: 'generate', keywords: ['unicode', 'bold', 'italic', 'font'], component: () => import('./tools/FancyTool.vue') },
];

const categories = [
    { key: 'count', label: 'TextTools.cat_count' },
    { key: 'transform', label: 'TextTools.cat_transform' },
    { key: 'compare', label: 'TextTools.cat_compare' },
    { key: 'extract', label: 'TextTools.cat_extract' },
    { key: 'generate', label: 'TextTools.cat_generate' },
];
</script>
