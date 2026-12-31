<template>
    <button type="button" class="ah-subtasks-more" :disabled="loading" @click.stop="more">
        {{ loading ? $t('List.loading_more') : $t('List.load_more', { n: left }) }}
    </button>
</template>

<script setup>
import { ref } from "vue";

const props = defineProps({
    left: { type: Number, required: true },
    load: { type: Function, required: true }
});

const loading = ref(false);

async function more() {
    loading.value = true;
    try {
        await props.load();
    } finally {
        loading.value = false;
    }
}
</script>

<style scoped>
.ah-subtasks-more {
    min-height: var(--hit-min);
    padding: 0;
    border: 0;
    background: none;
    color: var(--brand);
    font: 600 var(--fs-sm, 11.5px) var(--font-ui);
    cursor: pointer;
}
.ah-subtasks-more:hover:not(:disabled) { text-decoration: underline; }
.ah-subtasks-more:focus-visible { outline: none; box-shadow: var(--focus); }
.ah-subtasks-more:disabled { color: var(--ink-2); cursor: default; }
</style>
