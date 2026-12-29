<template>
    <section class="em" :aria-label="$t('Epics.members')">
        <div class="em__head">
            <h4 class="ah-label em__title">{{ $t('Epics.members') }}</h4>
            <button v-if="canEdit && !editing" ref="editButton" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="startEdit">{{ $t('Epics.edit_members') }}</button>
        </div>
        <template v-if="editing">
            <GoalPeoplePicker v-model="picked" :people="choices" />
            <div class="em__actions">
                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="stopEdit">{{ $t('Epics.cancel') }}</button>
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy" @click="save">{{ $t('Epics.save') }}</button>
            </div>
        </template>
        <ul v-else-if="members.length" class="em__list">
            <li v-for="person in members" :key="person.id" class="em__person">
                <span class="ah-avatar ah-avatar--sm" aria-hidden="true">
                    <AvatarImage :src="person.image">{{ person.initial }}</AvatarImage>
                </span>
                <span class="em__name">{{ person.name }}</span>
            </li>
        </ul>
        <p v-else class="ah-small em__none">{{ $t('Epics.members_none') }}</p>
    </section>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AvatarImage from '@/components/atom/AvatarImage/AvatarImage.vue';
import GoalPeoplePicker from '@/views/Goals/GoalPeoplePicker.vue';
import { useEpicPeople } from './epicPeople';

defineOptions({ name: 'EpicMembers' });

const props = defineProps({
    epic: { type: Object, required: true },
    projectData: { type: Object, required: true },
    canEdit: { type: Boolean, default: false },
    busy: { type: Boolean, default: false },
});
const emit = defineEmits(['save']);

const { t } = useI18n();
const { personOf, candidates } = useEpicPeople(() => props.projectData);
const editing = ref(false);
const picked = ref([]);
const editButton = ref(null);

const memberIds = computed(() => (Array.isArray(props.epic.memberIds) ? props.epic.memberIds.map(String) : []));
/* A member this browser no longer knows (someone who left the company) is still listed, so they can be seen and taken off. */
const members = computed(() => memberIds.value.map((id) => personOf(id) || { id, name: t('Epics.unknown_person'), image: '', initial: '?' }));

/* A member who can no longer be picked stays in the list, so saving does not drop them unasked. */
const choices = computed(() => {
    const offered = new Set(candidates.value.map((person) => person.id));
    return [...candidates.value, ...members.value.filter((person) => !offered.has(person.id))];
});

function startEdit() {
    picked.value = [...memberIds.value];
    editing.value = true;
}

function stopEdit() {
    editing.value = false;
    nextTick(() => editButton.value?.focus());
}

function save() {
    emit('save', [...picked.value], stopEdit);
}
</script>

<style scoped>
.em { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.em__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.em__title { margin: 0; }
.em__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.em__person { display: flex; align-items: center; gap: 8px; min-width: 0; font: var(--text-small); color: var(--ink); }
.em__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.em__none { margin: 0; }
.em__actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
