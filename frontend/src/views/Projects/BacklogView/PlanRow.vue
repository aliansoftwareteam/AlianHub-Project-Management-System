<template>
    <li class="pr" :class="{ 'is-ticked': ticked, 'has-tick': canTick, 'is-locked': task.archived }" v-bind="taskNavAttrs({ ...task, folderObjId: task.folderId })" :data-task="task._id" :data-carried="carried > 1 ? carried : null">
        <input
            v-if="canTick"
            type="checkbox"
            class="ah-check pr__tick"
            :checked="ticked"
            :disabled="task.archived"
            :aria-label="$t('Backlog.tick', { name: task.TaskName })"
            @click="$emit('tick', { range: $event.shiftKey })"
        />
        <button type="button" class="pr__name" :title="task.TaskName" @click="$emit('open')">
            <TaskTypeIcon v-if="type" :taskType="type" class="pr__type" />
            <span class="pr__key">{{ task.TaskKey }}</span>
            <span class="pr__title">{{ task.TaskName }}</span>
        </button>
        <span class="pr__tags">
            <span v-if="task.archived" class="ah-chip ah-chip--sm">{{ $t('Backlog.archived') }}</span>
            <span v-if="epic" class="ah-chip ah-chip--sm pr__epic" :title="epic.name"><i class="pr__dot" :style="{ background: epic.color }"></i><span>{{ epic.name }}</span></span>
            <span v-if="priority" class="ah-chip ah-chip--sm" :class="priority.tone">{{ priority.name }}</span>
            <TaskMenuPopup v-if="can.status" :items="otherStatuses" :label="$t('Backlog.status_of', { name: task.TaskName, status: statusName })" trigger-class="pr__edit" @choose="pickStatus">
                <span class="ah-chip ah-chip--sm ah-status-ink pr__status" :style="statusStyle">{{ statusName }}</span>
            </TaskMenuPopup>
            <span v-else class="ah-chip ah-chip--sm ah-status-ink pr__status" :style="statusStyle">{{ statusName }}</span>
        </span>
        <Assignee
            v-if="can.assignee"
            class="pr__people"
            :users="task.AssigneeUserId"
            :options="can.people(task)"
            :multiSelect="can.multiple"
            :isDisplayTeam="false"
            :showAddUser="false"
            @selected="(user) => $emit('assignee', { type: can.multiple ? 'add' : 'replace', uid: user.id })"
            @removed="(user) => $emit('assignee', { type: 'remove', uid: user.id })"
        >
            <template #trigger="{ open }">
                <button type="button" class="pr__edit" aria-haspopup="dialog" :aria-label="$t('Backlog.people_of', { name: task.TaskName, people: peopleNames || $t('Backlog.unassigned') })" :title="peopleNames || $t('Backlog.unassigned')" @click="open()">
                    <span v-for="person in people.slice(0, SHOWN_PEOPLE)" :key="person.id" class="ah-avatar ah-avatar--sm" aria-hidden="true">
                        <AvatarImage :src="person.image">{{ person.initial }}</AvatarImage>
                    </span>
                    <span v-if="people.length > SHOWN_PEOPLE" class="ah-small">{{ $t('Epics.more_count', { n: people.length - SHOWN_PEOPLE }) }}</span>
                    <ShellIcon v-if="!people.length" name="user" :size="14" class="pr__nobody" />
                </button>
            </template>
        </Assignee>
        <span v-else class="pr__people">
            <span v-for="person in people.slice(0, SHOWN_PEOPLE)" :key="person.id" class="ah-avatar ah-avatar--sm" role="img" :aria-label="person.name" :title="person.name">
                <AvatarImage :src="person.image">{{ person.initial }}</AvatarImage>
            </span>
            <span v-if="people.length > SHOWN_PEOPLE" class="ah-small">{{ $t('Epics.more_count', { n: people.length - SHOWN_PEOPLE }) }}</span>
        </span>
        <StoryPoints
            v-if="can.size"
            class="pr__points pr__points--edit"
            :pointsVal="task.points"
            :estimationScale="projectData.estimationScale || 'fibonacci'"
            emptyLabel="–"
            :buttonLabel="$t('Backlog.points_of', { name: task.TaskName, points: task.points ?? '–' })"
            @select="$emit('points', $event)"
        />
        <span v-else class="pr__points" :class="{ 'is-empty': task.points === null }" :title="$t('Scrum.story_points_empty')">{{ task.points === null ? '–' : task.points }}</span>
        <slot name="actions"></slot>
    </li>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';
import { statusChipStyle } from '@/utils/statusChipColors';
import { priorityMeta } from '@/components/molecules/Home/homeFormat';
import Assignee from '@/components/molecules/Assignee/Assignee.vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import { taskNavAttrs } from '@/components/organisms/TaskDetailOverlay/taskNavigation';
import TaskMenuPopup from '@/views/Projects/components/taskMenu/TaskMenuPopup.vue';
import AvatarImage from '@/components/atom/AvatarImage/AvatarImage.vue';
import StoryPoints from '@/components/atom/StoryPoints/StoryPoints.vue';
import TaskTypeIcon from '@/components/atom/TaskTypeIcon/TaskTypeIcon.vue';
import { useEpicPeople } from '../EpicsView/epicPeople';

defineOptions({ name: 'PlanRow' });

const props = defineProps({
    task: { type: Object, required: true },
    projectData: { type: Object, required: true },
    epic: { type: Object, default: null },
    canTick: { type: Boolean, default: false },
    ticked: { type: Boolean, default: false },
    /** What may be changed in the row: { size, status, assignee, multiple, people(task) }. */
    can: { type: Object, default: () => ({}) },
    /** How many tasks a drag of this row takes along. */
    carried: { type: Number, default: 1 },
});
const emit = defineEmits(['tick', 'open', 'points', 'status', 'assignee']);

const SHOWN_PEOPLE = 2;

const { getters } = useStore();
const { personOf } = useEpicPeople();

const type = computed(() => (props.projectData.taskTypeCounts || []).find((item) => item.key === props.task.TaskTypeKey) || null);
const priority = computed(() => {
    const found = (getters['settings/companyPriority'] || []).find((item) => item.value === props.task.Task_Priority);
    return found ? { name: found.name, tone: priorityMeta(found.value).cls } : null;
});
const status = computed(() => (props.projectData.taskStatusData || []).find((item) => item.key === props.task.statusKey));
const statusName = computed(() => status.value?.name || props.task.statusText);
const statusStyle = computed(() => (status.value?.textColor ? statusChipStyle(status.value) : null));
const statuses = computed(() => props.projectData.taskStatusData || []);
const otherStatuses = computed(() => statuses.value.filter((item) => item.key !== props.task.statusKey).map((item) => ({ id: String(item.key), label: item.name })));
const pickStatus = (key) => emit('status', statuses.value.find((item) => String(item.key) === key));
const people = computed(() => props.task.AssigneeUserId.map(personOf).filter(Boolean));
const peopleNames = computed(() => people.value.map((person) => person.name).join(', '));
</script>

<style scoped>
.pr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto 34px auto;
    grid-template-areas: "name tags people points actions";
    align-items: center;
    gap: 8px;
    min-height: 36px;
    padding: 4px 10px;
    border-bottom: 1px solid var(--hairline);
    background: var(--surface);
    list-style: none;
}
.pr.has-tick { grid-template-columns: 16px minmax(0, 1fr) auto auto 34px auto; grid-template-areas: "tick name tags people points actions"; }
.pr:hover { background: var(--surface-hover); }
.pr.is-ticked { background: var(--brand-tint); }
.pr__tick { grid-area: tick; }
.pr__name {
    grid-area: name;
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: var(--text-body);
    text-align: start;
    cursor: pointer;
}
.pr__name:hover .pr__title { text-decoration: underline; }
.pr__name:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 4px; }
.pr__name :deep(.pr__type) { width: 16px; height: 16px; }
.pr__key { flex: none; font: var(--text-data); color: var(--ink-2); }
.pr__title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pr__tags { grid-area: tags; display: flex; align-items: center; justify-content: flex-end; gap: 4px; min-width: 0; }
.pr__epic { max-width: 110px; gap: 4px; }
.pr__epic > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pr__dot { flex: none; width: 7px; height: 7px; border-radius: 50%; }
.pr__status { display: inline-block; max-width: 110px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pr :deep(.pr__edit) { display: inline-flex; align-items: center; justify-content: center; gap: 2px; min-width: 24px; min-height: 24px; padding: 0; border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; cursor: pointer; }
.pr :deep(.pr__edit:hover) { background: var(--fill); }
.pr :deep(.pr__edit:focus-visible) { outline: 2px solid var(--brand); outline-offset: 1px; }
.pr__nobody { color: var(--ink-2); }
.pr__people { grid-area: people; display: flex; align-items: center; gap: 2px; }
.pr__points { grid-area: points; justify-self: center; font: var(--text-data); color: var(--ink); font-variant-numeric: tabular-nums; }
.pr__points.is-empty { color: var(--ink-2); }

.pr__points--edit :deep(.sp-menu) { left: auto; right: 0; }
.pr.sortable-ghost { opacity: .45; box-shadow: inset 0 2px 0 var(--brand); }
.pr.sortable-fallback { display: flex; width: 240px !important; height: 36px !important; border: 1px solid var(--hairline); border-radius: 8px; box-shadow: var(--shadow-pop); }
.pr.sortable-fallback > :not(.pr__name) { display: none; }
.pr.sortable-fallback[data-carried]::after {
    content: attr(data-carried);
    position: absolute;
    top: -8px;
    inset-inline-start: -8px;
    min-width: 20px;
    padding: 0 5px;
    border-radius: 10px;
    background: var(--brand);
    color: var(--on-brand);
    font: var(--fw-strong) var(--fs-sm)/20px var(--font-ui);
    text-align: center;
}

@container plan-section (max-width: 619px) {
    .pr { grid-template-columns: minmax(0, 1fr) auto 34px auto; grid-template-areas: "name name name actions" "tags people points points"; row-gap: 2px; }
    .pr.has-tick { grid-template-columns: 16px minmax(0, 1fr) auto 34px auto; grid-template-areas: "tick name name name actions" ". tags people points points"; }
    .pr__tags { justify-content: flex-start; overflow: hidden; }
    .pr__points { justify-self: end; }
}
</style>
