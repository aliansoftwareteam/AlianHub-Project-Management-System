<template>
    <ToolAppShell title-key="DataTools.title" subtitle-key="DataTools.subtitle" :tools="TOOLS" :categories="categories" />
</template>

<script setup>
import { ToolAppShell } from '../shared';
import './dataTools.css';

const TOOLS = [
    { id: 'csv-viewer', name: 'DataTools.csv_viewer', desc: 'DataTools.csv_viewer_desc', icon: '▦', category: 'view', keywords: ['table', 'spreadsheet', 'open'], component: () => import('./tools/CsvViewerTool.vue') },
    { id: 'json-viewer', name: 'DataTools.json_viewer', desc: 'DataTools.json_viewer_desc', icon: '🌳', category: 'view', keywords: ['tree', 'path', 'inspect'], component: () => import('./tools/JsonViewerTool.vue') },
    { id: 'csv-json', name: 'DataTools.csv_json', desc: 'DataTools.csv_json_desc', icon: '⇄', category: 'convert', keywords: ['convert', 'export', 'import'], component: () => import('./tools/CsvJsonTool.vue') },
    { id: 'delimiter', name: 'DataTools.delimiter_tool', desc: 'DataTools.delimiter_tool_desc', icon: '⇥', category: 'convert', keywords: ['tsv', 'tab', 'semicolon', 'pipe', 'separator'], component: () => import('./tools/DelimiterTool.vue') },
    { id: 'csv-sql', name: 'DataTools.csv_sql', desc: 'DataTools.csv_sql_desc', icon: '🗄', category: 'convert', keywords: ['insert', 'database', 'mysql', 'postgres'], component: () => import('./tools/CsvSqlTool.vue') },
    { id: 'csv-cleaner', name: 'DataTools.cleaner', desc: 'DataTools.cleaner_desc', icon: '🧹', category: 'clean', keywords: ['duplicates', 'trim', 'empty', 'dedupe'], component: () => import('./tools/CleanerTool.vue') },
    { id: 'columns', name: 'DataTools.columns', desc: 'DataTools.columns_desc', icon: '▥', category: 'clean', keywords: ['reorder', 'split', 'merge', 'remove'], component: () => import('./tools/ColumnsTool.vue') },
    { id: 'sort-filter', name: 'DataTools.sort_filter', desc: 'DataTools.sort_filter_desc', icon: '⇅', category: 'analyze', keywords: ['order', 'query', 'where'], component: () => import('./tools/SortFilterTool.vue') },
    { id: 'stats', name: 'DataTools.stats', desc: 'DataTools.stats_desc', icon: 'Σ', category: 'analyze', keywords: ['average', 'mean', 'median', 'summary', 'statistics'], component: () => import('./tools/StatsTool.vue') },
    { id: 'chart', name: 'DataTools.chart', desc: 'DataTools.chart_desc', icon: '📊', category: 'analyze', keywords: ['graph', 'bar', 'line', 'pie', 'plot'], component: () => import('./tools/ChartTool.vue') },
    { id: 'mock-data', name: 'DataTools.mock', desc: 'DataTools.mock_desc', icon: '🎲', category: 'generate', keywords: ['fake', 'sample', 'test', 'random'], component: () => import('./tools/MockDataTool.vue') },
];

const categories = [
    { key: 'view', label: 'DataTools.cat_view' },
    { key: 'convert', label: 'DataTools.cat_convert' },
    { key: 'clean', label: 'DataTools.cat_clean' },
    { key: 'analyze', label: 'DataTools.cat_analyze' },
    { key: 'generate', label: 'DataTools.cat_generate' },
];
</script>
