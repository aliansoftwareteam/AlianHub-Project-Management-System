<template>
    <EpicsSidePanel v-if="visible" v-bind="$attrs" />
</template>

<script setup>
/* `shown` is a getter, not a value: read here, opening the panel re-renders only this host, not the project page around it. */
import { computed, defineAsyncComponent } from 'vue';

defineOptions({ inheritAttrs: false });
const props = defineProps({ shown: { type: Function, required: true } });
const visible = computed(() => props.shown());
const EpicsSidePanel = defineAsyncComponent(() => import(/* webpackChunkName: "epics-panel" */ './EpicsSidePanel.vue'));
</script>
