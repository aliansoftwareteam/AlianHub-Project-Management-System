<template>
    <div ref="host" class="imt-canvas" role="img" :aria-label="label || $t('ImageTools.preview')" data-test="image-preview"></div>
</template>

<script setup>
import { ref, watch, onMounted } from 'vue';

const props = defineProps({
    canvas: { type: Object, default: null },
    label: { type: String, default: '' },
});

const host = ref(null);

function mount() {
    if (!host.value) return;
    host.value.replaceChildren(...(props.canvas ? [props.canvas] : []));
}

onMounted(mount);
watch(() => props.canvas, mount);
</script>
