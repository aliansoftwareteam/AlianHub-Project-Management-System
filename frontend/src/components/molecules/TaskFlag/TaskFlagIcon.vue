<template>
    <svg class="tf-icon" :width="size" :height="size" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M3.5 1.75v12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none" />
        <path d="M4 2.5h8.2l-1.9 3.25 1.9 3.25H4z" fill="currentColor" />
    </svg>
</template>

<script setup>
defineOptions({ name: "TaskFlagIcon" });

defineProps({
    size: { type: Number, default: 14 }
});
</script>

<style scoped>
.tf-icon { flex: none; display: inline-block; vertical-align: middle; }
</style>
