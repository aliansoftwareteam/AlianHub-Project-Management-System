<template>
    <div class="ed ah-scroll" :style="colorStyle">
        <div class="ed__top">
            <button ref="backButton" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="$emit('back')">
                <ShellIcon name="arrowLeft" :size="13" />
                <span>{{ $t('Epics.back_to_epics') }}</span>
            </button>
        </div>

        <div v-if="missing" class="ed__blank">
            <div class="ah-empty ed__blank-card">
                <p class="ed__blank-title">{{ $t('Epics.not_found_title') }}</p>
                <p class="ed__blank-text">{{ $t('Epics.not_found_text') }}</p>
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" @click="$emit('back')">{{ $t('Epics.back_to_epics') }}</button>
            </div>
        </div>
        <div v-else-if="loadFailed && !epic" class="ed__blank">
            <div class="ah-empty ed__blank-card" role="alert">
                <p class="ed__blank-title">{{ $t('Epics.load_epic_failed') }}</p>
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" @click="reload">{{ $t('Epics.try_again') }}</button>
            </div>
        </div>
        <p v-else-if="!epic" class="ed__note ah-muted" role="status">{{ $t('Epics.loading_epic') }}</p>
        <template v-else>
            <header class="ed__head">
                <EpicForm v-if="editing" :epic="epic" :projectData="projectData" :busy="saving" @save="saveEpic" @cancel="closeEdit" />
                <template v-else>
                    <div class="ed__title-row">
                        <span class="ed__dot" aria-hidden="true"></span>
                        <h2 class="ah-h2 ed__name" :title="epic.name">{{ epic.name }}</h2>
                        <span v-if="archived" class="ah-chip ah-chip--sm ah-chip--automation">{{ $t('Epics.archived') }}</span>
                        <span class="ed__spacer"></span>
                        <button v-if="editable" ref="editButton" type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="editing = true">
                            <ShellIcon name="edit" :size="13" />
                            <span>{{ $t('Epics.edit') }}</span>
                        </button>
                        <DropDown v-if="canEdit" mode="menu" themed :title="$t('Epics.actions_for', { name: epic.name })">
                            <template #button="{ triggerAttrs }">
                                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="$t('Epics.actions_for', { name: epic.name })" v-bind="triggerAttrs">
                                    <ShellIcon name="dots" :size="15" />
                                </button>
                            </template>
                            <template #options>
                                <DropDownOption v-if="archived" @click="setArchived(false)">
                                    <span class="ah-menu-row">{{ $t('Epics.restore') }}</span>
                                </DropDownOption>
                                <DropDownOption v-else-if="archivable" @click="setArchived(true)">
                                    <span class="ah-menu-row">{{ $t('Epics.archive') }}</span>
                                </DropDownOption>
                                <DropDownOption v-else @click="toast.info(t('Epics.archive_needs_done'), TOAST)">
                                    <span class="ah-menu-row ed__menu-off">{{ $t('Epics.archive') }}</span>
                                </DropDownOption>
                                <DropDownOption @click="confirmingDelete = true">
                                    <span class="ah-menu-row ah-menu-row--danger">{{ $t('Epics.delete') }}</span>
                                </DropDownOption>
                            </template>
                        </DropDown>
                    </div>
                    <div class="ed__meta">
                        <EpicStatus :epic="epic" :editable="editable" @change="setStatus" />
                        <span v-if="epic.priority" class="ah-chip ah-chip--sm" :class="PRIORITY_CHIPS[epic.priority]">{{ $t(`Epics.priority_${epic.priority}`) }}</span>
                        <span class="ed__owner">
                            <span v-if="owner" class="ah-avatar ah-avatar--sm" aria-hidden="true">
                                <AvatarImage :src="owner.image">{{ owner.initial }}</AvatarImage>
                            </span>
                            <span :class="{ 'ah-muted': !owner }">{{ owner ? owner.name : $t('Epics.unassigned') }}</span>
                        </span>
                        <span v-if="dates" class="ah-small">{{ dates }}</span>
                    </div>
                </template>
            </header>
            <p v-if="archived" class="ed__archived ah-small">{{ $t('Epics.archived_note') }}</p>

            <div class="ed__body">
                <div class="ed__main">
                    <div class="ah-tabs ed__views" role="group" :aria-label="$t('Epics.detail_view')">
                        <button type="button" class="ah-tab" data-view="tasks" :class="{ 'is-active': view === 'tasks' }" :aria-pressed="view === 'tasks'" @click="view = 'tasks'">{{ $t('Epics.detail_tasks') }}</button>
                        <button type="button" class="ah-tab" data-view="report" :class="{ 'is-active': view === 'report' }" :aria-pressed="view === 'report'" @click="view = 'report'">{{ $t('Epics.detail_report') }}</button>
                    </div>
                    <EpicReport v-if="view === 'report'" :epicId="epicId" :epicName="epic.name" :version="tasksVersion" />
                    <EpicTasks
                        v-else
                        :epicId="epicId"
                        :projectData="projectData"
                        :canEdit="editable"
                        :filter="filter"
                        :version="tasksVersion"
                        @changed="reload"
                        @clearFilter="filter = null"
                    />
                </div>
                <aside class="ed__side">
                    <EpicSummary v-if="summary" :summary="summary" :projectData="projectData" :filter="filter" @filter="toggleFilter" />
                    <EpicMembers :epic="epic" :projectData="projectData" :canEdit="editable" :busy="saving" @save="saveMembers" />
                    <EpicLinks :epic="epic" :canEdit="editable" @saved="keep" />
                    <section class="ed__about" :aria-label="$t('Epics.description')">
                        <div class="ed__about-head">
                            <h4 class="ah-label ed__about-title">{{ $t('Epics.description') }}</h4>
                            <button v-if="editable && !describing" ref="describeButton" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="startDescribing">{{ $t('Epics.edit_description') }}</button>
                        </div>
                        <template v-if="describing">
                            <textarea
                                ref="descriptionInput"
                                v-model="descriptionDraft"
                                class="ah-input ed__about-input"
                                rows="5"
                                :placeholder="$t('Epics.description_placeholder')"
                                :aria-label="$t('Epics.description')"
                                @keydown.esc.stop="stopDescribing"
                            ></textarea>
                            <div class="ed__about-actions">
                                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="stopDescribing">{{ $t('Epics.cancel') }}</button>
                                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="saving" @click="saveDescription">{{ $t('Epics.save') }}</button>
                            </div>
                        </template>
                        <p v-else-if="epic.description" class="ed__about-text">{{ epic.description }}</p>
                        <p v-else class="ah-small ed__about-none">{{ $t('Epics.description_none') }}</p>
                    </section>
                </aside>
            </div>
        </template>

        <ConfirmDelete
            v-if="confirmingDelete && epic"
            :title="$t('Epics.delete_title', { name: epic.name })"
            :description="$t('Epics.delete_desc', { n: epic.taskCount || 0 }, epic.taskCount || 0)"
            :confirmLabel="$t('Epics.delete')"
            :cancelLabel="$t('Epics.cancel')"
            :busy="deleting"
            @confirm="deleteEpic"
            @cancel="confirmingDelete = false"
        />
    </div>
</template>

<script setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useToast } from 'vue-toast-notification';
import { apiRequest } from '@/services';
import AvatarImage from '@/components/atom/AvatarImage/AvatarImage.vue';
import ConfirmDelete from '@/components/atom/ConfirmDelete/ConfirmDelete.vue';
import DropDown from '@/components/molecules/DropDown/DropDown.vue';
import DropDownOption from '@/components/molecules/DropDownOption/DropDownOption.vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import { onTaskClosed } from '@/components/organisms/TaskDetailOverlay/useTaskOverlay';
import { useEpicsChanged } from '@/components/molecules/Epics/epicsChanged';
import EpicForm from './EpicForm.vue';
import EpicLinks from './EpicLinks.vue';
import EpicMembers from './EpicMembers.vue';
import EpicStatus from './EpicStatus.vue';
import EpicSummary from './EpicSummary.vue';
import EpicTasks from './EpicTasks.vue';
const EpicReport = defineAsyncComponent(() => import(/* webpackChunkName: "epic-report" */ './EpicReport.vue'));
import { sameFilter } from './epicDetail';
import { PRIORITY_CHIPS, datesOf, isArchivable } from './epicList';
import { useEpicPeople } from './epicPeople';

defineOptions({ name: 'EpicDetail' });

const props = defineProps({
    epicId: { type: String, required: true },
    projectData: { type: Object, required: true },
    canEdit: { type: Boolean, default: false },
    startEditing: { type: Boolean, default: false },
});
const emit = defineEmits(['back']);

const TOAST = { position: 'top-right' };
const ARCHIVED = 2;
const NOT_FOUND = 404;

const { t } = useI18n();
const toast = useToast();
const { personOf } = useEpicPeople();

const epic = ref(null);
const summary = ref(null);
const missing = ref(false);
const loadFailed = ref(false);
const editing = ref(false);
const saving = ref(false);
const deleting = ref(false);
const confirmingDelete = ref(false);
const describing = ref(false);
const descriptionDraft = ref('');
const filter = ref(null);
const tasksVersion = ref(0);
const view = ref('tasks');
watch(() => props.epicId, () => { view.value = 'tasks'; });
const backButton = ref(null);
const editButton = ref(null);
const descriptionInput = ref(null);
const describeButton = ref(null);

const archived = computed(() => epic.value?.deletedStatusKey === ARCHIVED);
const editable = computed(() => props.canEdit && !archived.value);
const archivable = computed(() => isArchivable(epic.value));
const colorStyle = computed(() => (epic.value?.color ? { '--epic-color': epic.value.color } : null));
const owner = computed(() => personOf(epic.value?.ownerUserId));
const dates = computed(() => datesOf(epic.value, t));

const ok = (response) => Boolean(response?.data?.status);
const failed = (response, fallbackKey) => toast.error(response?.data?.statusText || t(fallbackKey), TOAST);

/* An epic of another project is not shown here: this page reads its statuses, tags and rights from the project that is open. */
const isOfThisProject = (found) => String(found?.ProjectID || '') === String(props.projectData?._id || '');

function keep(saved) {
    if (String(saved?._id || '') === props.epicId) epic.value = saved;
}

function loadEpic() {
    const asked = props.epicId;
    loadFailed.value = false;
    return apiRequest('get', `/api/v2/epics/${asked}`)
        .then((response) => {
            if (asked !== props.epicId) return;
            if (!ok(response)) {
                loadFailed.value = true;
                return;
            }
            missing.value = !isOfThisProject(response.data.data);
            if (!missing.value) epic.value = response.data.data;
        })
        .catch((error) => {
            if (asked !== props.epicId) return;
            if (error?.response?.status === NOT_FOUND) {
                missing.value = true;
                return;
            }
            loadFailed.value = true;
            console.error('ERROR in fetch epic: ', error);
        });
}

function loadSummary() {
    const asked = props.epicId;
    return apiRequest('get', `/api/v2/epics/${asked}/summary`)
        .then((response) => {
            if (asked === props.epicId && ok(response)) summary.value = response.data.data;
        })
        .catch((error) => {
            if (error?.response?.status !== NOT_FOUND) console.error('ERROR in fetch epic summary: ', error);
        });
}

function reload() {
    loadEpic();
    loadSummary();
}

watch([() => props.epicId, () => props.projectData?._id], () => {
    epic.value = null;
    summary.value = null;
    missing.value = false;
    loadFailed.value = false;
    editing.value = false;
    describing.value = false;
    filter.value = null;
    reload();
}, { immediate: true });

watch(epic, (shown, was) => {
    if (shown && !was && props.startEditing && editable.value) editing.value = true;
});

function reloadAll() {
    reload();
    tasksVersion.value += 1;
}

useEpicsChanged(() => props.projectData?._id, reloadAll);
// A status, assignee or due date changed in the task's own panel announces nothing about the epic.
onBeforeUnmount(onTaskClosed(reloadAll));

onMounted(() => backButton.value?.focus());

function toggleFilter(item) {
    filter.value = sameFilter(filter.value, item) ? null : { kind: item.kind, value: item.value, label: item.label };
    if (filter.value) view.value = 'tasks';
}

function put(changes) {
    saving.value = true;
    return apiRequest('put', `/api/v2/epics/${props.epicId}`, changes)
        .then((response) => {
            if (!ok(response)) {
                failed(response, 'Epics.save_failed');
                return false;
            }
            keep(response.data.data);
            return true;
        })
        .catch((error) => {
            failed(error?.response, 'Epics.save_failed');
            return false;
        })
        .finally(() => { saving.value = false; });
}

// The form leaves the page when it closes, so the focus goes back to the button that opened it.
function closeEdit() {
    editing.value = false;
    nextTick(() => editButton.value?.focus());
}

async function saveEpic(changes) {
    if (!Object.keys(changes).length || await put(changes)) closeEdit();
}

async function setStatus(select) {
    // The select is not bound two-way, so a refused change has to be put back on screen by hand.
    if (!(await put({ status: select.value }))) select.value = epic.value?.status || 'open';
}

async function saveMembers(memberIds, done) {
    if (await put({ memberIds })) done();
}

function startDescribing() {
    descriptionDraft.value = epic.value?.description || '';
    describing.value = true;
    nextTick(() => descriptionInput.value?.focus());
}

function stopDescribing() {
    describing.value = false;
    nextTick(() => describeButton.value?.focus());
}

async function saveDescription() {
    if (descriptionDraft.value === (epic.value?.description || '') || await put({ description: descriptionDraft.value })) stopDescribing();
}

function setArchived(archive) {
    apiRequest('post', `/api/v2/epics/${props.epicId}/${archive ? 'archive' : 'restore'}`)
        .then((response) => {
            if (!ok(response)) return failed(response, 'Epics.save_failed');
            keep(response.data.data);
            editing.value = false;
            describing.value = false;
            return toast.success(t(archive ? 'Epics.archived_toast' : 'Epics.restored_toast', { name: epic.value.name }), TOAST);
        })
        .catch((error) => failed(error?.response, 'Epics.save_failed'));
}

function deleteEpic() {
    if (deleting.value) return;
    deleting.value = true;
    apiRequest('delete', `/api/v2/epics/${props.epicId}`)
        .then((response) => {
            if (!ok(response)) return failed(response, 'Epics.delete_failed');
            confirmingDelete.value = false;
            return emit('back');
        })
        .catch((error) => failed(error?.response, 'Epics.delete_failed'))
        .finally(() => { deleting.value = false; });
}
</script>

<style scoped>
.ed { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 12px; padding: 12px 16px 24px; container: epic-detail / inline-size; }
.ed__top { display: flex; }
.ed__note { margin: 0; padding: 16px 0; }
.ed__blank { flex: 1; display: grid; place-items: center; padding: 24px; }
.ed__blank-card { display: flex; flex-direction: column; align-items: center; gap: 10px; max-width: 420px; text-align: center; }
.ed__blank-title { margin: 0; font: var(--text-body); font-weight: var(--fw-title); color: var(--ink); }
.ed__blank-text { margin: 0; }
.ed__head { display: flex; flex-direction: column; gap: 8px; padding: 12px 16px; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface); }
.ed__title-row { display: flex; align-items: center; gap: 10px; min-width: 0; }
.ed__dot { flex: none; width: 12px; height: 12px; border-radius: 50%; background: var(--epic-color, var(--agent)); }
.ed__name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed__spacer { flex: 1; }
.ed__menu-off { color: var(--ink-2); opacity: .55; }
.ed__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font: var(--text-small); color: var(--ink); }
.ed__owner { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.ed__archived { margin: 0; padding: 8px 12px; border-radius: var(--r-md, 6px); background: var(--fill); color: var(--ink-2); }
.ed__main { display: flex; flex-direction: column; gap: var(--sp-3); min-width: 0; }
.ed__views { align-self: flex-start; }
.ed__body { display: grid; grid-template-columns: minmax(0, 1fr) 300px; align-items: start; gap: 16px; }
.ed__side { display: flex; flex-direction: column; gap: 16px; padding: 12px 14px; border: 1px solid var(--hairline); border-radius: var(--r-card); background: var(--surface); min-width: 0; }
.ed__about { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.ed__about-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ed__about-title { margin: 0; }
.ed__about-input { width: 100%; height: auto; resize: vertical; }
.ed__about-actions { display: flex; justify-content: flex-end; gap: 8px; }
.ed__about-text { margin: 0; font: var(--text-small); color: var(--ink); white-space: pre-wrap; overflow-wrap: anywhere; }
.ed__about-none { margin: 0; }

@container epic-detail (max-width: 859px) {
    .ed__body { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 767px) {
    .ed { padding: 8px 12px 20px; }
    .ed__title-row { flex-wrap: wrap; }
}
</style>
