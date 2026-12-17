<template>
    <div v-if="modelValue" class="epics__overlay" @click.self="$emit('update:modelValue', false)">
        <div class="epics__card">
            <div class="d-flex align-items-center justify-content-between epics__head">
                <span class="epics__title">{{ $t('Projects.epics') }}</span>
                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm epics__close" :aria-label="$t('Epics.close')" @click="$emit('update:modelValue', false)">&#10005;</button>
            </div>

            <div class="epics__create">
                <input
                    v-model="newEpicName"
                    type="text"
                    class="ah-input epics__input"
                    :placeholder="$t('Projects.epic_name_placeholder')"
                    @keydown.enter="createEpic"
                />
                <div class="d-flex align-items-center epics__create-meta">
                    <select v-model="newEpicPriority" class="ah-input epics__select" :title="$t('Projects.epic_priority')">
                        <option value="low">{{ $t('Projects.priority_low') }}</option>
                        <option value="medium">{{ $t('Projects.priority_medium') }}</option>
                        <option value="high">{{ $t('Projects.priority_high') }}</option>
                    </select>
                    <input v-model="newEpicStartDate" type="date" class="ah-input epics__date" :title="$t('Projects.epic_start_date')" />
                    <input v-model="newEpicDueDate" type="date" class="ah-input epics__date" :title="$t('Projects.epic_due_date')" />
                    <button type="button" class="ah-btn ah-btn--primary ah-btn--sm epics__add" :disabled="isSaving" @click="createEpic">{{ $t('Projects.add_epic') }}</button>
                </div>
            </div>

            <div v-if="isLoading && !epics.length" class="epics__empty">{{ $t('Projects.searching') }}</div>
            <div v-else-if="!epics.length" class="epics__empty">{{ $t('Projects.no_epics') }}</div>
            <div v-else>
                <div v-for="epic in epics" :key="'epic-'+epic._id" class="epics__row" :style="epicColor(epic)">
                    <EpicForm
                        v-if="editingId === String(epic._id)"
                        :epic="epic"
                        :projectData="projectData"
                        :busy="isSaving"
                        @save="saveEpic(epic, $event)"
                        @cancel="editingId = ''"
                    />
                    <template v-else>
                        <div class="d-flex align-items-center justify-content-between">
                            <div class="d-flex align-items-center epics__row-main">
                                <span class="epics__dot"></span>
                                <span class="epics__name">{{ epic.name }}</span>
                                <span v-if="epic.priority" class="epics__badge" :class="'epics__badge--'+epic.priority">{{ priorityLabel(epic.priority) }}</span>
                            </div>
                            <div class="d-flex align-items-center epics__row-actions">
                                <select
                                    :value="epic.status || 'open'"
                                    class="epics__status-select"
                                    :class="'epics__status-select--'+(epic.status || 'open')"
                                    @change="updateEpicStatus(epic, $event.target)"
                                >
                                    <option value="open">{{ $t('Projects.epic_status_open') }}</option>
                                    <option value="in_progress">{{ $t('Projects.epic_status_in_progress') }}</option>
                                    <option value="done">{{ $t('Projects.epic_status_done') }}</option>
                                </select>
                                <span class="epics__count">{{ progressOf(epic) }}% · {{ epic.completedCount || 0 }}/{{ epic.taskCount || 0 }}</span>
                                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm epics__icon-btn" :title="$t('Epics.edit')" :aria-label="$t('Epics.edit_epic', { name: epic.name })" @click="editingId = String(epic._id)">&#9998;</button>
                                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm epics__icon-btn epics__delete" :title="$t('Epics.delete')" :aria-label="$t('Epics.delete_epic', { name: epic.name })" @click="pendingDelete = epic">&#10005;</button>
                            </div>
                        </div>
                        <div class="epics__bar">
                            <div class="epics__bar-fill" :style="{ width: progressOf(epic) + '%' }"></div>
                        </div>
                        <div class="d-flex align-items-center flex-wrap epics__meta">
                            <span class="epics__meta-item">{{ $t('Projects.epic_owner') }}: {{ ownerName(epic) }}</span>
                            <span v-if="epic.startDate" class="epics__meta-item">{{ $t('Projects.epic_start_date') }}: {{ formatDate(epic.startDate) }}</span>
                            <span v-if="epic.dueDate" class="epics__meta-item">{{ $t('Projects.epic_due_date') }}: {{ formatDate(epic.dueDate) }}</span>
                        </div>
                    </template>
                </div>
            </div>
        </div>
        <ConfirmDelete
            v-if="pendingDelete"
            :title="$t('Epics.delete_title', { name: pendingDelete.name })"
            :description="$t('Epics.delete_desc', { n: pendingDelete.taskCount || 0 }, pendingDelete.taskCount || 0)"
            :confirmLabel="$t('Epics.delete')"
            :cancelLabel="$t('Epics.cancel')"
            :busy="isDeleting"
            @confirm="deleteEpic"
            @cancel="pendingDelete = null"
        />
    </div>
</template>

<script setup>
import { defineEmits, defineProps, inject, ref, watch } from "vue";
import { useToast } from "vue-toast-notification";
import { useI18n } from "vue-i18n";
import { apiRequest } from '@/services';
import { useGetterFunctions } from "@/composable";
import ConfirmDelete from '@/components/atom/ConfirmDelete/ConfirmDelete.vue';
import EpicForm from './EpicForm.vue';
import { useEpicsChanged } from './epicsChanged';

const TOAST = { position: 'top-right' };
const $toast = useToast();
const { t } = useI18n();
const { getUser } = useGetterFunctions();
const userId = inject('$userId');

const props = defineProps({
    projectData: {
        type: Object,
        required: true
    },
    modelValue: {
        type: Boolean,
        default: false
    }
});

defineEmits(['update:modelValue']);

const epics = ref([]);
const isLoading = ref(false);
const isSaving = ref(false);
const isDeleting = ref(false);
const editingId = ref('');
const pendingDelete = ref(null);
const newEpicName = ref('');
const newEpicPriority = ref('medium');
const newEpicStartDate = ref('');
const newEpicDueDate = ref('');

const PRIORITY_KEYS = { low: 'Projects.priority_low', medium: 'Projects.priority_medium', high: 'Projects.priority_high' };

watch(() => props.modelValue, (open) => {
    if (open) fetchEpics();
    else {
        editingId.value = '';
        pendingDelete.value = null;
    }
});

useEpicsChanged(() => (props.modelValue ? props.projectData?._id : ''), fetchEpics);

const failed = (response, fallbackKey) => $toast.error(response?.data?.statusText || t(fallbackKey), TOAST);

function fetchEpics() {
    isLoading.value = true;
    apiRequest('get', `/api/v2/epics?projectId=${props.projectData._id}`)
    .then((response) => {
        epics.value = response.data?.status ? (response.data.data || []) : [];
        if (editingId.value && !epics.value.some((epic) => String(epic._id) === editingId.value)) editingId.value = '';
    })
    .catch((error) => console.error('ERROR in fetch epics: ', error))
    .finally(() => { isLoading.value = false; });
}

const epicColor = (epic) => (epic.color ? { '--epic-color': epic.color } : null);

function progressOf(epic) {
    if (!epic.taskCount) return 0;
    return Math.min(100, Math.round(((epic.completedCount || 0) / epic.taskCount) * 100));
}

function priorityLabel(priority) {
    return PRIORITY_KEYS[priority] ? t(PRIORITY_KEYS[priority]) : priority;
}

function ownerName(epic) {
    if (!epic.ownerUserId) return t('Projects.epic_unassigned');
    const user = getUser(epic.ownerUserId);
    return (user && user.Employee_Name) ? user.Employee_Name : t('Projects.epic_unassigned');
}

function formatDate(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

function replaceEpic(saved) {
    const at = epics.value.findIndex((epic) => String(epic._id) === String(saved._id));
    if (at !== -1) epics.value.splice(at, 1, saved);
}

function createEpic() {
    const name = newEpicName.value.trim();
    if (!name || isSaving.value) return;
    isSaving.value = true;
    const user = getUser(userId.value);
    apiRequest('post', '/api/v2/epics', {
        name,
        projectId: props.projectData._id,
        priority: newEpicPriority.value,
        ownerUserId: user.id,
        startDate: newEpicStartDate.value || undefined,
        dueDate: newEpicDueDate.value || undefined,
        userData: { id: user.id, Employee_Name: user.Employee_Name },
    }).then((response) => {
        if (response.data?.status) {
            newEpicName.value = '';
            newEpicStartDate.value = '';
            newEpicDueDate.value = '';
            newEpicPriority.value = 'medium';
            fetchEpics();
        } else {
            failed(response, 'Epics.save_failed');
        }
    }).catch((error) => failed(error?.response, 'Epics.save_failed'))
    .finally(() => { isSaving.value = false; });
}

function saveEpic(epic, changes) {
    if (!Object.keys(changes).length) {
        editingId.value = '';
        return;
    }
    isSaving.value = true;
    apiRequest('put', `/api/v2/epics/${epic._id}`, changes)
    .then((response) => {
        if (response.data?.status) {
            replaceEpic(response.data.data);
            editingId.value = '';
        } else {
            failed(response, 'Epics.save_failed');
        }
    }).catch((error) => failed(error?.response, 'Epics.save_failed'))
    .finally(() => { isSaving.value = false; });
}

function updateEpicStatus(epic, select) {
    const status = select.value;
    // The select is not bound two-way, so a refused change has to be put back on screen by hand.
    const putBack = (response) => {
        select.value = epic.status || 'open';
        failed(response, 'Epics.save_failed');
    };
    apiRequest('put', `/api/v2/epics/${epic._id}`, { status })
    .then((response) => {
        if (response.data?.status) {
            epic.status = status;
        } else {
            putBack(response);
        }
    }).catch((error) => putBack(error?.response));
}

function deleteEpic() {
    const epic = pendingDelete.value;
    if (!epic || isDeleting.value) return;
    isDeleting.value = true;
    apiRequest('delete', `/api/v2/epics/${epic._id}`)
    .then((response) => {
        if (response.data?.status) {
            epics.value = epics.value.filter((row) => String(row._id) !== String(epic._id));
            pendingDelete.value = null;
        } else {
            failed(response, 'Epics.delete_failed');
        }
    }).catch((error) => failed(error?.response, 'Epics.delete_failed'))
    .finally(() => { isDeleting.value = false; });
}
</script>

<style scoped>
.epics__overlay {
    position: fixed;
    inset: 0;
    background: var(--scrim);
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
}
.epics__card {
    background: var(--surface);
    color: var(--ink);
    color-scheme: var(--scheme);
    border-radius: 10px;
    width: min(620px, 94vw);
    max-height: 74vh;
    overflow-y: auto;
    padding: 16px 20px;
    box-shadow: var(--shadow-modal);
}
.epics__head { margin-bottom: 12px; }
.epics__title { font: var(--text-h2); }
.epics__close { color: var(--ink-2); }
.epics__close:hover { color: var(--danger); }
.epics__create { margin-bottom: 14px; }
.epics__create-meta { gap: 8px; margin-top: 8px; flex-wrap: wrap; }
.ah-input.epics__select, .ah-input.epics__date { width: auto; }
.epics__add { margin-left: auto; }
.epics__empty { padding: 8px 0; font: var(--text-small); color: var(--ink-2); }
.epics__row { padding: 10px 0; border-bottom: 1px solid var(--hairline); }
.epics__row-main { min-width: 0; flex: 1; }
.epics__row-actions { gap: 6px; flex: none; }
.epics__dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    margin-right: 8px;
    flex: none;
    background: var(--epic-color, var(--agent));
}
.epics__name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--text-body);
    font-weight: var(--fw-title);
}
.epics__badge {
    margin-left: 8px;
    border-radius: 4px;
    padding: 1px 6px;
    font-size: var(--fs-2xs);
    font-weight: 700;
    text-transform: capitalize;
    white-space: nowrap;
}
.epics__badge--low { background: var(--fill); color: var(--ink-label); }
.epics__badge--medium { background: var(--brand-tint); color: var(--brand); }
.epics__badge--high { background: var(--danger-bg); color: var(--danger-ink); }
.epics__status-select {
    border: 1px solid var(--hairline);
    border-radius: 12px;
    padding: 2px 6px;
    font-size: var(--fs-xs);
    background: var(--surface);
    color: var(--ink);
    cursor: pointer;
}
.epics__status-select--open { color: var(--ink-label); }
.epics__status-select--in_progress { color: var(--warn-ink); border-color: var(--warn); background: var(--warn-bg); }
.epics__status-select--done { color: var(--ok-ink); border-color: var(--ok); background: var(--ok-bg); }
.epics__count { white-space: nowrap; font-size: var(--fs-xs); color: var(--ink-2); }
.epics__icon-btn { padding: 0 6px; }
.epics__delete:hover { color: var(--danger); }
.epics__bar {
    height: 6px;
    border-radius: 3px;
    background: var(--fill);
    margin-top: 8px;
    overflow: hidden;
}
.epics__bar-fill { height: 100%; border-radius: 3px; transition: width 0.2s; background: var(--epic-color, var(--agent)); }
.epics__meta { gap: 14px; margin-top: 6px; font-size: var(--fs-xs); color: var(--ink-2); }
.epics__meta-item { white-space: nowrap; }
</style>
