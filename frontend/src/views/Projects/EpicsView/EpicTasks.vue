<template>
    <section class="et" :aria-label="$t('Epics.tasks')">
        <div class="et__bar">
            <h3 class="ah-h3">{{ $t('Epics.tasks') }}</h3>
            <span v-if="filter" class="ah-chip et__filter">
                <span class="et__filter-name">{{ $t('Epics.showing', { name: filter.label }) }}</span>
                <button type="button" class="et__filter-clear" :aria-label="$t('Epics.clear_filter')" :title="$t('Epics.clear_filter')" @click="$emit('clearFilter')">
                    <ShellIcon name="x" :size="11" />
                </button>
            </span>
            <span class="et__spacer"></span>
            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="openInList(epicId)">
                <ShellIcon name="externalLink" :size="13" />
                <span>{{ $t('Epics.open_in_list') }}</span>
            </button>
            <button v-if="canEdit" ref="addButton" type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :aria-expanded="adding" @click="toggleAdding">
                <ShellIcon name="plus" :size="13" />
                <span>{{ $t('Epics.add_existing') }}</span>
            </button>
        </div>

        <div v-if="adding" class="et__add">
            <input
                ref="searchInput"
                v-model="needle"
                type="search"
                class="ah-input"
                :placeholder="$t('Epics.add_existing_search')"
                :aria-label="$t('Epics.add_existing_search')"
                @input="onSearchInput"
                @keydown.esc.stop="toggleAdding"
            />
            <p v-if="!needle.trim()" class="ah-small et__add-note">{{ $t('Epics.add_existing_hint') }}</p>
            <p v-else-if="searching && !found.length" class="ah-small et__add-note" role="status">{{ $t('Epics.tasks_loading') }}</p>
            <p v-else-if="!found.length" class="ah-small et__add-note">{{ $t('Epics.add_existing_none') }}</p>
            <ul v-else class="et__found ah-scroll">
                <li v-for="task in found" :key="task._id" class="et__found-row">
                    <span class="et__key">{{ task.TaskKey }}</span>
                    <span class="et__found-name" :title="task.TaskName">{{ task.TaskName }}</span>
                    <span v-if="otherEpicOf(task)" class="ah-small et__found-epic">{{ $t('Epics.in_epic', { name: otherEpicOf(task) }) }}</span>
                    <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :disabled="busyId === task._id" :aria-label="$t('Epics.add_task', { name: task.TaskName })" @click="addTask(task)">{{ $t('Epics.add') }}</button>
                </li>
            </ul>
        </div>

        <p v-if="failed" class="ah-small et__note" role="alert">{{ $t('Epics.tasks_failed') }}</p>
        <p v-else-if="loading && !tasks.length" class="ah-small et__note" role="status">{{ $t('Epics.tasks_loading') }}</p>
        <p v-else-if="!tasks.length" class="ah-small et__note">{{ $t(filter ? 'Epics.tasks_none_filtered' : 'Epics.tasks_none') }}</p>
        <div v-else class="et__table">
            <div class="et__head ah-label" aria-hidden="true">
                <span>{{ $t('Epics.task_name') }}</span>
                <span>{{ $t('Epics.status') }}</span>
                <span>{{ $t('Epics.assignees') }}</span>
                <span>{{ $t('Epics.due_date') }}</span>
                <span>{{ $t('Epics.list') }}</span>
                <span></span>
            </div>
            <ul class="et__rows">
                <li v-for="task in tasks" :key="task._id" class="et__row">
                    <button type="button" class="et__name" :title="task.TaskName" @click="open(task)">
                        <span class="et__key">{{ task.TaskKey }}</span>
                        <span class="et__title">{{ task.TaskName }}</span>
                    </button>
                    <span class="et__cell et__status">
                        <span class="ah-chip ah-chip--sm ah-status-ink" :style="statusStyle(task)">{{ statusName(task) }}</span>
                    </span>
                    <span class="et__cell et__people">
                        <span v-for="person in peopleOf(task).shown" :key="person.id" class="ah-avatar ah-avatar--sm" role="img" :aria-label="person.name" :title="person.name">
                            <AvatarImage :src="person.image">{{ person.initial }}</AvatarImage>
                        </span>
                        <span v-if="peopleOf(task).more" class="ah-small">{{ $t('Epics.more_count', { n: peopleOf(task).more }) }}</span>
                    </span>
                    <span class="et__cell et__due ah-small" :class="{ 'is-late': task.overdue }">{{ dueOf(task) }}</span>
                    <span class="et__cell et__list ah-small" :title="task.listName">{{ task.listName }}</span>
                    <span class="et__cell et__remove">
                        <button
                            v-if="canEdit"
                            type="button"
                            class="ah-btn ah-btn--ghost ah-btn--sm"
                            :disabled="busyId === task._id"
                            :title="$t('Epics.remove_from_epic')"
                            :aria-label="$t('Epics.remove_task', { name: task.TaskName })"
                            @click="removeTask(task)"
                        >
                            <ShellIcon name="x" :size="13" />
                        </button>
                    </span>
                </li>
            </ul>
            <button v-if="nextCursor" type="button" class="ah-btn ah-btn--ghost ah-btn--sm et__more" :disabled="loading" @click="load({ more: true })">{{ $t('Epics.load_more') }}</button>
        </div>
    </section>
</template>

<script setup>
import { inject, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useToast } from 'vue-toast-notification';
import { apiRequest } from '@/services';
import * as env from '@/config/env';
import { useCustomComposable } from '@/composable';
import { typedSearchText } from '@/utils/searchText';
import { statusChipStyle } from '@/utils/statusChipColors';
import AvatarImage from '@/components/atom/AvatarImage/AvatarImage.vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import { openTask } from '@/components/organisms/TaskDetailOverlay/useTaskOverlay';
import { useProjectEpics } from '@/components/molecules/Epics/projectEpics';
import { tasksPath } from './epicDetail';
import { useEpicPeople } from './epicPeople';

defineOptions({ name: 'EpicTasks' });

const props = defineProps({
    epicId: { type: String, required: true },
    projectData: { type: Object, required: true },
    canEdit: { type: Boolean, default: false },
    filter: { type: Object, default: null },
    version: { type: Number, default: 0 },
});
const emit = defineEmits(['changed', 'clearFilter']);

const TOAST = { position: 'top-right' };
const SHOWN_PEOPLE = 3;
const FOUND_MAX = 10;
const SEARCH_WAIT_MS = 300;

const { t } = useI18n();
const toast = useToast();
const { debounce } = useCustomComposable();
const { personOf } = useEpicPeople();
const companyId = inject('$companyId', ref(''));
const openInList = inject('openEpicInList', () => {});

const tasks = ref([]);
const nextCursor = ref(null);
const loading = ref(false);
const failed = ref(false);
const busyId = ref('');
const adding = ref(false);
const needle = ref('');
const found = ref([]);
const searching = ref(false);
const searchInput = ref(null);
const addButton = ref(null);
const epics = useProjectEpics(() => adding.value);
let asked = 0;

/* `atLeast` reads pages until that many rows are back, so a reload keeps the rows "Load more" had already brought. */
async function load({ more = false, atLeast = 0 } = {}) {
    const ticket = ++asked;
    loading.value = true;
    failed.value = false;
    try {
        let rows = more ? tasks.value : [];
        let cursor = more ? nextCursor.value : '';
        do {
            const response = await apiRequest('get', tasksPath(props.epicId, props.filter, cursor));
            if (ticket !== asked) return;
            if (!response?.data?.status) {
                failed.value = true;
                return;
            }
            const { items = [], nextCursor: next = null } = response.data.data || {};
            rows = [...rows, ...items];
            cursor = next;
        } while (cursor && rows.length < atLeast);
        tasks.value = rows;
        nextCursor.value = cursor;
    } catch (error) {
        if (ticket !== asked) return;
        console.error('ERROR in fetch epic tasks: ', error);
        failed.value = true;
    } finally {
        if (ticket === asked) loading.value = false;
    }
}

watch([() => props.epicId, () => props.filter], () => load(), { immediate: true });
watch(() => props.version, () => load({ atLeast: tasks.value.length }));

const statusOf = (task) => (props.projectData.taskStatusData || []).find((status) => status.key === task.statusKey);
const statusName = (task) => statusOf(task)?.name || task.statusText;
const statusStyle = (task) => {
    const status = statusOf(task);
    return status?.textColor ? statusChipStyle(status) : null;
};

const peopleOf = (task) => {
    const people = task.AssigneeUserId.map(personOf).filter(Boolean);
    return { shown: people.slice(0, SHOWN_PEOPLE), more: Math.max(0, people.length - SHOWN_PEOPLE) };
};
const dueOf = (task) => (task.DueDate ? new Date(task.DueDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

const open = (task) => openTask({ companyId: companyId.value, projectId: task.ProjectID, sprintId: task.sprintId, folderId: task.folderId, taskId: task._id });

const refused = (response, fallbackKey) => toast.error(response?.data?.statusText || t(fallbackKey), TOAST);

function assign(task, epicId, fallbackKey) {
    busyId.value = task._id;
    return apiRequest('post', '/api/v2/epics/assign', { taskId: task._id, epicId })
        .then((response) => {
            if (response?.data?.status) return true;
            refused(response, fallbackKey);
            return false;
        })
        .catch((error) => {
            refused(error?.response, fallbackKey);
            return false;
        })
        .finally(() => { busyId.value = ''; });
}

async function removeTask(task) {
    if (!(await assign(task, null, 'Epics.remove_failed'))) return;
    tasks.value = tasks.value.filter((row) => row._id !== task._id);
    if (adding.value) search();
    emit('changed');
}

async function addTask(task) {
    if (!(await assign(task, props.epicId, 'Epics.assign_failed'))) return;
    found.value = found.value.filter((row) => row._id !== task._id);
    emit('changed');
    load({ atLeast: tasks.value.length + 1 });
}

function toggleAdding() {
    adding.value = !adding.value;
    needle.value = '';
    found.value = [];
    nextTick(() => (adding.value ? searchInput : addButton).value?.focus());
}

const otherEpicOf = (task) => (task.epicId ? epics.byId.value.get(String(task.epicId))?.name || '' : '');

/* /api/v1/task/find turns the ids under `objId` into ObjectIds; it answers only tasks this person can open. */
function search() {
    const text = typedSearchText(needle.value.trim());
    if (!text) {
        found.value = [];
        return;
    }
    const sought = needle.value;
    searching.value = true;
    const findQuery = [
        {
            $match: {
                ProjectID: { objId: { $in: [props.projectData._id] } },
                deletedStatusKey: { $in: [0, undefined] },
                epicId: { objId: { $nin: [props.epicId] } },
                $or: [{ TaskName: { $regex: text, $options: 'i' } }, { TaskKey: { $regex: text, $options: 'i' } }],
            },
        },
        { $project: { TaskName: 1, TaskKey: 1, epicId: 1 } },
        { $limit: FOUND_MAX },
    ];
    apiRequest('post', `${env.TASK}/find`, { findQuery })
        .then((response) => {
            if (sought === needle.value) found.value = Array.isArray(response.data) ? response.data : [];
        })
        .catch((error) => {
            console.error('ERROR in search tasks for an epic: ', error);
            found.value = [];
        })
        .finally(() => { searching.value = false; });
}
const onSearchInput = debounce(search, SEARCH_WAIT_MS);
</script>

<style scoped>
.et { display: flex; flex-direction: column; gap: 10px; min-width: 0; container: epic-tasks / inline-size; }
.et__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.et__spacer { flex: 1; }
.et__filter { gap: 4px; max-width: 100%; }
.et__filter-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.et__filter-clear { display: inline-flex; padding: 2px; border: 0; border-radius: 50%; background: none; color: inherit; cursor: pointer; }
.et__filter-clear:hover { background: var(--surface-hover); }
.et__add { display: flex; flex-direction: column; gap: 6px; padding: 10px; border: 1px solid var(--hairline); border-radius: var(--r-md, 6px); background: var(--surface-2); }
.et__add-note { margin: 0; }
.et__found { list-style: none; max-height: 260px; margin: 0; padding: 0; overflow-y: auto; }
.et__found-row { display: flex; align-items: center; gap: 8px; padding: 4px 2px; border-bottom: 1px solid var(--hairline); }
.et__found-row:last-child { border-bottom: 0; }
.et__found-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.et__found-epic { flex: none; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.et__note { margin: 0; padding: 12px 0; }
.et__table { border: 1px solid var(--hairline); border-radius: var(--r-md, 6px); background: var(--surface); overflow: hidden; }
.et__head, .et__row {
    display: grid;
    grid-template-columns: minmax(160px, 1fr) 120px 84px 72px 120px 32px;
    align-items: center;
    gap: 10px;
    padding: 6px 12px;
}
.et__head { border-bottom: 1px solid var(--hairline); background: var(--surface-2); }
.et__rows { list-style: none; margin: 0; padding: 0; }
.et__row { min-height: 40px; border-bottom: 1px solid var(--hairline); }
.et__row:last-child { border-bottom: 0; }
.et__row:hover { background: var(--surface-hover); }
.et__name {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: var(--text-body);
    text-align: start;
    cursor: pointer;
}
.et__name:hover .et__title { text-decoration: underline; }
.et__name:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 4px; }
.et__key { flex: none; font: var(--text-data); color: var(--ink-3); }
.et__title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.et__cell { min-width: 0; display: flex; align-items: center; gap: 4px; }
.et__status .ah-chip { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-block; line-height: 18px; }
.et__due { white-space: nowrap; }
.et__due.is-late { color: var(--danger-ink); }
.et__list { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.et__remove { justify-content: flex-end; }
.et__more { margin: 6px 12px; }

@container epic-tasks (max-width: 639px) {
    .et__head { display: none; }
    .et__row {
        grid-template-columns: minmax(0, 1fr) auto 32px;
        grid-template-areas: "name name remove" "status people due" "list list list";
        row-gap: 4px;
        padding: 8px 12px;
    }
    .et__name { grid-area: name; }
    .et__status { grid-area: status; }
    .et__people { grid-area: people; }
    .et__due { grid-area: due; }
    .et__list { grid-area: list; }
    .et__remove { grid-area: remove; }
    .et__list:empty, .et__due:empty { display: none; }
}
</style>
