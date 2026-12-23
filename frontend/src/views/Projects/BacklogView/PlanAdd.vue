<template>
    <form class="pa" @submit.prevent="save">
        <input
            ref="field"
            v-model="name"
            type="text"
            class="ah-input pa__name"
            :maxlength="NAME_MAX"
            :readonly="busy"
            :placeholder="$t('Backlog.add_task')"
            :aria-label="$t('Backlog.add_task_to', { name: place })"
        />
    </form>
</template>

<script setup>
import { nextTick, ref } from 'vue';

defineOptions({ name: 'PlanAdd' });

const props = defineProps({
    place: { type: String, default: '' },
    /** (name) => Promise of whether the task was made. */
    add: { type: Function, required: true },
});

const NAME_MAX = 255;

const field = ref(null);
const name = ref('');
const busy = ref(false);

async function save() {
    const wanted = name.value.trim();
    if (!wanted || busy.value) return;
    busy.value = true;
    if (await props.add(wanted)) name.value = '';
    busy.value = false;
    nextTick(() => field.value?.focus());
}
</script>

<style scoped>
.pa { padding: 8px 12px; }
.pa__name { width: 100%; }
</style>
