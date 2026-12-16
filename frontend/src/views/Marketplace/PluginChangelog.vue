<template>
    <ol class="pcl" data-test="plugin-changelog">
        <li v-for="entry in entries" :key="entry.version" class="pcl__entry">
            <span class="pcl__version">v{{ entry.version }}</span>
            <span v-if="entry.date" class="pcl__date">{{ entry.date }}</span>
            <p class="pcl__changes">{{ entry.changes }}</p>
        </li>
    </ol>
</template>

<script setup>
defineProps({
    entries: { type: Array, required: true },
});
</script>

<style scoped>
.pcl { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 10px; }
.pcl__version { font-size: 12px; font-weight: 600; color: var(--ink); margin-right: 8px; }
.pcl__date { font-size: 11px; color: var(--ink-2); }
.pcl__changes { margin: 2px 0 0; font-size: 12.5px; line-height: 1.55; color: var(--ink-2); white-space: pre-line; }
</style>
