<template>
    <form class="pa" @submit.prevent="save">
        <TaskMenuPopup v-if="types.length > 1" :items="choices" :label="$t('Backlog.type_of_new', { name: type.name })" trigger-class="pa__type" @choose="pick">
            <TaskTypeIcon :taskType="type" />
        </TaskMenuPopup>
        <input
            ref="input"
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
import { computed, ref } from 'vue';
import TaskTypeIcon from '@/components/atom/TaskTypeIcon/TaskTypeIcon.vue';
import TaskMenuPopup from '@/views/Projects/components/taskMenu/TaskMenuPopup.vue';

defineOptions({ name: 'PlanAdd' });

const props = defineProps({
    place: { type: String, default: '' },
    /** The task types of the project; the first one is taken until another is picked. */
    types: { type: Array, default: () => [] },
    /** (name, type) => Promise of whether the task was made. */
    add: { type: Function, required: true },
});

const NAME_MAX = 255;

const name = ref('');
const busy = ref(false);

const picked = ref('');
const type = computed(() => props.types.find((item) => String(item.key) === picked.value) || props.types[0]);
const choices = computed(() => props.types.map((item) => ({ id: String(item.key), label: item.name })));
const input = ref(null);
function pick(key) {
    picked.value = key;
    input.value?.focus();
}

async function save() {
    const wanted = name.value.trim();
    if (!wanted || busy.value) return;
    busy.value = true;
    if (await props.add(wanted, type.value)) name.value = '';
    busy.value = false;
}
</script>

<style scoped>
.pa { display: flex; align-items: center; gap: 6px; padding: 8px 12px; }
.pa__name { flex: 1; min-width: 0; }
:deep(.pa__type) { display: inline-flex; flex: none; align-items: center; justify-content: center; width: var(--hit-min); height: var(--hit-min); padding: 0; border: 1px solid var(--hairline); border-radius: var(--r-ctl, 8px); background: var(--surface); cursor: pointer; }
:deep(.pa__type:hover) { background: var(--surface-hover); }
:deep(.pa__type:focus-visible) { outline: 2px solid var(--brand); outline-offset: 2px; }
:deep(.pa__type .tticon__box) { width: 16px; height: 16px; }
</style>
