<template>
    <div class="epic-picker d-flex align-items-center">
        <span class="epic-picker__label">{{ $t('Projects.epics') }}</span>
        <span v-if="!canEdit" class="epic-picker__fixed">
            <template v-if="currentEpic">
                <span class="epic-picker__dot" :style="dotStyle(currentEpic)"></span>{{ currentEpic.name }}
            </template>
            <span v-else class="ah-muted">{{ $t('Epics.no_epic') }}</span>
        </span>
        <span v-else class="position-re">
            <button ref="trigger" type="button" class="ah-btn ah-btn--ghost ah-btn--sm epic-picker__current" :class="{ 'is-set': currentEpic }" :aria-expanded="isOpen ? 'true' : 'false'" @click.stop="toggleOpen">
                <template v-if="currentEpic">
                    <span class="epic-picker__dot" :style="dotStyle(currentEpic)"></span>{{ currentEpic.name }}
                </template>
                <template v-else>{{ $t('Projects.select_epic') }}</template>
            </button>
            <span v-if="isOpen" class="epic-picker__overlay" @click.stop="isOpen = false"></span>
            <div v-if="isOpen" class="epic-picker__panel">
                <button
                    v-for="epic in epics"
                    :key="'pick-epic-'+epic._id"
                    type="button"
                    class="epic-picker__row"
                    :class="{'epic-picker__row--active': currentId === String(epic._id)}"
                    :aria-pressed="currentId === String(epic._id) ? 'true' : 'false'"
                    @click="assign(epic._id)"
                >
                    <span class="epic-picker__dot" :style="dotStyle(epic)"></span>
                    <span class="epic-picker__name">{{ epic.name }}</span>
                </button>
                <button v-if="currentId" type="button" class="epic-picker__row epic-picker__row--danger" @click="assign(null)">
                    {{ $t('Projects.remove_from_epic') }}
                </button>
                <div v-if="!epics.length" class="ah-muted epic-picker__row epic-picker__row--empty">{{ $t('Projects.no_epics') }}</div>
            </div>
        </span>
    </div>
</template>

<script setup>
import { computed, defineProps, inject, ref, watch } from "vue";
import { useToast } from "vue-toast-notification";
import { useI18n } from "vue-i18n";
import { apiRequest } from '@/services';
import { useGetterFunctions } from "@/composable";
import { useEscapeLayer } from "@/composable/useEscapeLayer";
import { useEpicsChanged } from './epicsChanged';

const { getUser } = useGetterFunctions();
const userId = inject('$userId');
const $toast = useToast();
const { t } = useI18n();
const assignFailed = (response) => $toast.error(response?.data?.statusText || t('Epics.assign_failed'), { position: 'top-right' });

const props = defineProps({
    task: {
        type: Object,
        required: true
    },
    canEdit: { type: Boolean, default: false }
});

const isOpen = ref(false);
const trigger = ref(null);
const epics = ref([]);
const localEpicId = ref(null);
const loadedFor = ref('');
const archivedEpic = ref(null);

const currentId = computed(() => {
    const id = localEpicId.value !== null ? localEpicId.value : props.task.epicId;
    return id ? String(id) : '';
});

/* The list holds live epics only, so a task in an archived epic shows that epic's name from a read of its own. */
const currentEpic = computed(() => {
    if (!currentId.value) return null;
    return epics.value.find((epic) => String(epic._id) === currentId.value)
        || (archivedEpic.value && String(archivedEpic.value._id) === currentId.value ? archivedEpic.value : null);
});

// A deleted epic answers 404 for good; without this every reload of the list would ask for it again.
const goneIds = new Set();

function fetchOutsideEpic() {
    const id = currentId.value;
    if (!id || !loadedFor.value || goneIds.has(id) || epics.value.some((epic) => String(epic._id) === id)) return;
    if (archivedEpic.value && String(archivedEpic.value._id) === id) return;
    apiRequest('get', `/api/v2/epics/${id}`)
    .then((response) => {
        if (response.data?.status && id === currentId.value) archivedEpic.value = response.data.data;
    })
    .catch((error) => {
        if (error?.response?.status === 404) goneIds.add(id);
        else console.error('ERROR in fetch epic: ', error);
    });
}

watch([currentId, epics], fetchOutsideEpic);

useEscapeLayer(isOpen, () => {
    isOpen.value = false;
    trigger.value?.focus();
});

const dotStyle = (epic) => (epic.color ? { '--epic-dot': epic.color } : null);

function toggleOpen() {
    isOpen.value = !isOpen.value;
    if (isOpen.value && loadedFor.value !== String(props.task.ProjectID)) {
        fetchEpics();
    }
}

function fetchEpics() {
    apiRequest('get', `/api/v2/epics?projectId=${props.task.ProjectID}`)
    .then((response) => {
        if (response.data?.status) {
            epics.value = response.data.data || [];
            loadedFor.value = String(props.task.ProjectID);
        }
    })
    .catch((error) => console.error('ERROR in fetch epics: ', error));
}

function assign(epicId) {
    isOpen.value = false;
    trigger.value?.focus();
    const user = getUser(userId.value);
    apiRequest('post', '/api/v2/epics/assign', {
        taskId: props.task._id,
        epicId,
        userData: { id: user.id, Employee_Name: user.Employee_Name },
    }).then((response) => {
        if (response.data?.status) {
            localEpicId.value = epicId || '';
        } else {
            assignFailed(response);
        }
    }).catch((error) => assignFailed(error?.response));
}

// Seed the epic list early so the current epic name renders without opening.
if (props.task?.ProjectID) {
    fetchEpics();
}

useEpicsChanged(() => loadedFor.value, fetchEpics);

// Someone else may move the task to another epic after this tab's own pick.
watch(() => props.task?.epicId, () => { localEpicId.value = null; });
</script>

<style scoped>
.epic-picker { margin-top: 10px; }
.epic-picker__label {
    margin-right: 12px;
    font: var(--fw-title, 600) var(--fs-lg, 14px)/var(--lh-snug, 1.3) var(--font-ui);
    color: var(--ink);
}
.epic-picker .epic-picker__current.is-set { color: var(--ink); }
.epic-picker__dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    margin-right: 6px;
    display: inline-block;
    flex: none;
    background: var(--epic-dot, var(--agent));
}
.epic-picker__overlay { position: fixed; inset: 0; z-index: 19; }
.epic-picker__panel {
    position: absolute;
    top: 30px;
    left: 0;
    z-index: 20;
    min-width: 220px;
    max-height: 240px;
    overflow-y: auto;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: var(--shadow-pop);
    padding: 4px 0;
}
.epic-picker__fixed { display: inline-flex; align-items: center; min-width: 0; color: var(--ink); font-size: var(--fs-md); }
.epic-picker__row {
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
    padding: 7px 12px;
    border: 0;
    background: none;
    color: inherit;
    font-family: inherit;
    font-size: var(--fs-md);
    text-align: left;
    cursor: pointer;
}
.epic-picker__row:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }
.epic-picker__row--empty { font-size: var(--fs-sm); cursor: default; }
.epic-picker__row:hover { background: var(--surface-hover); }
.epic-picker__row--active { background: var(--brand-tint); }
.epic-picker__row--danger { color: var(--danger); }
.epic-picker__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
