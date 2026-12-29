<template>
    <div class="ah-page ev">
        <EpicDetail v-if="openId" :epicId="openId" :projectData="projectData" :canEdit="canEdit" :startEditing="route.query.edit === '1'" @back="closeEpic" />
        <template v-else>
        <div class="ev__bar">
            <input
                v-model="search"
                type="search"
                class="ah-input ev__search"
                :placeholder="$t('Epics.search')"
                :aria-label="$t('Epics.search')"
            />
            <select v-model="prefs.status" class="ah-input ev__pick" :aria-label="$t('Epics.filter_status')">
                <option value="">{{ $t('Epics.all_statuses') }}</option>
                <option v-for="value in EPIC_STATUSES" :key="value" :value="value">{{ $t(`Epics.status_${value}`) }}</option>
            </select>
            <select v-model="prefs.owner" class="ah-input ev__pick" :aria-label="$t('Epics.filter_owner')">
                <option value="">{{ $t('Epics.all_owners') }}</option>
                <option :value="NO_OWNER">{{ $t('Epics.unassigned') }}</option>
                <option v-for="person in owners" :key="person.id" :value="person.id">{{ person.name }}</option>
            </select>
            <select v-model="prefs.sort" class="ah-input ev__pick" :aria-label="$t('Epics.sort_by')">
                <option v-for="value in EPIC_SORTS" :key="value" :value="value">{{ $t(`Epics.sort_${value}`) }}</option>
            </select>
            <label class="ev__archived">
                <AhSwitch v-model="archived" small :label="$t('Epics.show_archived')" />
                <span>{{ $t('Epics.archived') }}</span>
            </label>
            <div class="ah-tabs" role="group" :aria-label="$t('Epics.show_as')">
                <button
                    v-for="mode in EPIC_MODES"
                    :key="mode"
                    type="button"
                    class="ah-tab"
                    :class="{ 'is-active': prefs.mode === mode }"
                    :aria-pressed="prefs.mode === mode"
                    @click="prefs.mode = mode"
                >{{ $t(`Epics.view_${mode}`) }}</button>
            </div>
            <div v-if="prefs.mode === 'timeline'" class="ah-tabs" role="group" :aria-label="$t('Epics.zoom')">
                <button
                    v-for="zoom in EPIC_ZOOMS"
                    :key="zoom"
                    type="button"
                    class="ah-tab"
                    :class="{ 'is-active': prefs.zoom === zoom }"
                    :aria-pressed="prefs.zoom === zoom"
                    @click="prefs.zoom = zoom"
                >{{ $t(`Epics.zoom_${zoom}`) }}</button>
            </div>
            <span class="ev__spacer"></span>
            <button v-if="canEdit && !archived" type="button" class="ah-btn ah-btn--primary ah-btn--sm" @click="startCreate">
                <ShellIcon name="plus" :size="13" />
                <span>{{ $t('Epics.new_epic') }}</span>
            </button>
        </div>

        <form v-if="canEdit && !archived && !timelineShown" class="ev__create" @submit.prevent="createEpic">
            <input
                ref="createInput"
                v-model="newName"
                type="text"
                maxlength="120"
                class="ah-input ev__create-input"
                :placeholder="$t('Epics.new_epic_placeholder')"
                :aria-label="$t('Epics.new_epic_placeholder')"
            />
            <button type="submit" class="ah-btn ah-btn--secondary ah-btn--sm" :disabled="creating || !newName.trim()">{{ $t('Epics.add') }}</button>
        </form>

        <div v-if="loading && !epics.length" class="ev__note ah-muted" role="status">{{ $t('Epics.loading') }}</div>
        <div v-else-if="loadFailed && !epics.length" class="ev__blank">
            <div class="ah-empty ev__blank-card" role="alert">
                <p class="ev__blank-title">{{ $t('Epics.load_failed') }}</p>
                <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" @click="load">{{ $t('Epics.try_again') }}</button>
            </div>
        </div>
        <EpicTimeline
            v-else-if="timelineShown"
            ref="timelineEl"
            :epics="shown"
            :zoom="prefs.zoom"
            :canEdit="canEdit && !archived"
            :canCreate="canEdit && !archived"
            :canInsert="movable"
            :creating="creating"
            :revealId="revealId"
            :savingIds="savingDates"
            @setDates="setDates"
            @dates="saveDates"
            @create="createOnTimeline"
            @open="openEpic"
            @addTask="addTaskTo"
        />
        <div v-else-if="!epics.length" class="ev__blank">
            <div class="ah-empty ev__blank-card">
                <template v-if="archived">
                    <p class="ev__blank-title">{{ $t('Epics.no_archived') }}</p>
                    <p class="ev__blank-text">{{ $t('Epics.no_archived_text') }}</p>
                </template>
                <template v-else>
                    <p class="ev__blank-title">{{ $t('Epics.empty_title') }}</p>
                    <p class="ev__blank-text">{{ $t('Epics.empty_text') }}</p>
                    <button v-if="canEdit" type="button" class="ah-btn ah-btn--primary ah-btn--sm" @click="startCreate">{{ $t('Epics.new_epic') }}</button>
                </template>
            </div>
        </div>
        <p v-else-if="prefs.mode === 'timeline'" class="ev__note ah-muted">{{ $t('Epics.no_match') }}</p>
        <div v-else class="ev__list ah-scroll">
            <div class="ev__head ah-label" aria-hidden="true">
                <span></span><span></span>
                <span>{{ $t('Epics.name') }}</span>
                <span>{{ $t('Epics.status') }}</span>
                <span>{{ $t('Epics.priority') }}</span>
                <span>{{ $t('Epics.owner') }}</span>
                <span>{{ $t('Epics.dates') }}</span>
                <span>{{ $t('Epics.progress') }}</span>
                <span class="ev__head-tasks">{{ $t('Epics.tasks') }}</span>
                <span></span>
            </div>
            <div ref="listEl" role="list" :aria-label="$t('Projects.epics')">
                <EpicRow
                    v-for="(epic, index) in shown"
                    :key="String(epic._id)"
                    :epic="epic"
                    :projectData="projectData"
                    :canEdit="canEdit"
                    :archived="archived"
                    :movable="movable"
                    :editing="editingId === String(epic._id)"
                    :dragging="draggingId === String(epic._id)"
                    :busy="saving"
                    :draggable="movable && editingId !== String(epic._id) ? 'true' : null"
                    @open="openEpic(epic)"
                    @dragstart="onDragStart(epic, $event)"
                    @dragend="draggingId = ''"
                    @dragover="onDragOver"
                    @drop="onDrop(index, $event)"
                    @edit="editingId = String(epic._id)"
                    @cancel="closeEdit(epic)"
                    @save="saveEpic(epic, $event)"
                    @status="setStatus(epic, $event)"
                    @archive="setArchived(epic, true)"
                    @archiveRefused="toast.info(t('Epics.archive_needs_done'), TOAST)"
                    @restore="setArchived(epic, false)"
                    @delete="pendingDelete = epic"
                    @move="moveBy(epic, index, $event)"
                />
            </div>
            <p v-if="!shown.length" class="ev__note ah-muted">{{ $t('Epics.no_match') }}</p>
        </div>
        </template>

        <ConfirmDelete
            v-if="pendingDelete"
            :title="$t('Epics.delete_title', { name: pendingDelete.name })"
            :description="$t('Epics.delete_desc', { n: pendingDelete.taskCount || 0 }, pendingDelete.taskCount || 0)"
            :confirmLabel="$t('Epics.delete')"
            :cancelLabel="$t('Epics.cancel')"
            :busy="deleting"
            @confirm="deleteEpic"
            @cancel="pendingDelete = null"
        />
    </div>
</template>

<script setup>
import { computed, inject, nextTick, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useToast } from 'vue-toast-notification';
import { apiRequest } from '@/services';
import { useCustomComposable, useGetterFunctions } from '@/composable';
import AhSwitch from '@/components/molecules/Setting/AhSwitch.vue';
import ConfirmDelete from '@/components/atom/ConfirmDelete/ConfirmDelete.vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import { useEpicsChanged } from '@/components/molecules/Epics/epicsChanged';
import { openQuickCreate } from '@/components/organisms/QuickCreateTask/quickCreateTask';
import EpicDetail from './EpicDetail.vue';
import EpicRow from './EpicRow.vue';
import EpicTimeline from './EpicTimeline.vue';
import { epicIdFrom } from './epicDetail';
import { EPIC_MODES, EPIC_SORTS, EPIC_STATUSES, EPIC_ZOOMS, NO_OWNER, filterEpics, placeAt, placeNewAbove, prefsKey, readPrefs, sortEpics, writePrefs } from './epicList';

defineOptions({ name: 'EpicsView' });

const props = defineProps({
    projectData: { type: Object, default: () => ({}) },
});

const TOAST = { position: 'top-right' };
const { t } = useI18n();
const toast = useToast();
const route = useRoute();
const router = useRouter();
const { checkPermission } = useCustomComposable();
const { getUser } = useGetterFunctions();
const userId = inject('$userId');

const epics = ref([]);
const loading = ref(false);
const loadFailed = ref(false);
const creating = ref(false);
const saving = ref(false);
const savingDates = ref([]);
const deleting = ref(false);
const archived = ref(false);
const search = ref('');
const newName = ref('');
const editingId = ref('');
const draggingId = ref('');
const pendingDelete = ref(null);
const createInput = ref(null);
const timelineEl = ref(null);
const revealId = ref('');
const listEl = ref(null);
let moving = false;
let reloadAfterMove = false;

const projectId = computed(() => String(props.projectData?._id || ''));
const openId = computed(() => epicIdFrom(route.query));
const storageKey = computed(() => prefsKey(userId?.value, projectId.value));
const prefs = reactive(readPrefs(window.localStorage, storageKey.value));
watch(storageKey, (key) => Object.assign(prefs, readPrefs(window.localStorage, key)));
watch(prefs, () => writePrefs(window.localStorage, storageKey.value, prefs));

const canEdit = computed(() => checkPermission('task.task_create', props.projectData?.isGlobalPermission) === true);
const filtered = computed(() => Boolean(search.value.trim() || prefs.status || prefs.owner));
const shown = computed(() => sortEpics(filterEpics(epics.value, { search: search.value, status: prefs.status, owner: prefs.owner }), prefs.sort));
const timelineShown = computed(() => prefs.mode === 'timeline' && Boolean(shown.value.length || (!epics.value.length && canEdit.value && !archived.value)));
const movable = computed(() => canEdit.value && !archived.value && prefs.sort === 'manual' && !filtered.value);

const owners = computed(() => {
    const ids = [...new Set(epics.value.map((epic) => String(epic.ownerUserId || '')).filter(Boolean))];
    if (prefs.owner && prefs.owner !== NO_OWNER && !ids.includes(prefs.owner)) ids.push(prefs.owner);
    return ids.map((id) => ({ id, name: getUser(id)?.Employee_Name || id })).sort((a, b) => a.name.localeCompare(b.name));
});

const failed = (response, fallbackKey) => toast.error(response?.data?.statusText || t(fallbackKey), TOAST);
const ok = (response) => Boolean(response?.data?.status);

function load() {
    if (!projectId.value) return;
    const asked = `${projectId.value}:${archived.value}`;
    const current = () => asked === `${projectId.value}:${archived.value}`;
    loading.value = true;
    apiRequest('get', `/api/v2/epics?projectId=${projectId.value}${archived.value ? '&archived=1' : ''}`)
        .then((response) => {
            if (!current()) return;
            if (!ok(response)) throw new Error(response?.data?.statusText || 'epics');
            loadFailed.value = false;
            epics.value = response.data.data || [];
            if (editingId.value && !epics.value.some((epic) => String(epic._id) === editingId.value)) editingId.value = '';
        })
        .catch((error) => {
            console.error('ERROR in fetch epics: ', error);
            if (current()) loadFailed.value = true;
        })
        .finally(() => { if (current()) loading.value = false; });
}

watch([projectId, archived], () => {
    epics.value = [];
    editingId.value = '';
    loadFailed.value = false;
    load();
}, { immediate: true });
// Our own sortIndex writes announce themselves; a reload between two of them would show a half-written order.
useEpicsChanged(() => projectId.value, () => {
    if (moving) reloadAfterMove = true;
    else load();
});

const replaceEpic = (saved) => {
    const at = epics.value.findIndex((epic) => String(epic._id) === String(saved._id));
    if (at !== -1) epics.value.splice(at, 1, saved);
};
const dropEpic = (epic) => {
    epics.value = epics.value.filter((row) => String(row._id) !== String(epic._id));
};

const openEpic = (epic) => router.push({ query: { ...route.query, epic: String(epic._id) } });

function closeEpic() {
    const query = { ...route.query };
    delete query.epic;
    delete query.edit;
    router.push({ query });
}

// The list stays loaded behind the page of one epic, so it is read again on the way back, the browser's Back included.
watch(openId, (id) => {
    if (!id) load();
});

function startCreate() {
    if (timelineShown.value && timelineEl.value) timelineEl.value.startAdd();
    else nextTick(() => createInput.value?.focus());
}

/* `below` is the row the new epic goes right above; without it the server puts the epic on top. */
async function createOnTimeline(fields, below) {
    if (creating.value) return;
    creating.value = true;
    try {
        const { sortIndex, changes } = placeNewAbove(sortEpics(epics.value, 'manual'), below?._id);
        if (changes.length && !(await saveOrder(changes))) return;
        const response = await apiRequest('post', '/api/v2/epics', { ...fields, sortIndex, projectId: projectId.value, priority: 'medium', ownerUserId: userId?.value || undefined });
        if (!ok(response)) {
            failed(response, 'Epics.save_failed');
            return;
        }
        epics.value = [...epics.value, response.data.data];
        revealId.value = String(response.data.data._id);
        load();
    } catch (error) {
        failed(error?.response, 'Epics.save_failed');
    } finally {
        creating.value = false;
    }
}

const addTaskTo = (epic) => openQuickCreate({ projectId: projectId.value, epicId: String(epic._id) });

function createEpic() {
    const name = newName.value.trim();
    if (!name || creating.value) return;
    creating.value = true;
    apiRequest('post', '/api/v2/epics', { name, projectId: projectId.value, priority: 'medium', ownerUserId: userId?.value || undefined })
        .then((response) => {
            if (!ok(response)) return failed(response, 'Epics.save_failed');
            newName.value = '';
            return load();
        })
        .catch((error) => failed(error?.response, 'Epics.save_failed'))
        .finally(() => { creating.value = false; });
}

function setDates(epic) {
    prefs.mode = 'list';
    editingId.value = String(epic._id);
    nextTick(() => listEl.value?.querySelector('.epic-form')?.scrollIntoView({ block: 'nearest' }));
}

// The form leaves the page when it closes, so the focus goes back to where it was opened from.
function closeEdit(epic) {
    editingId.value = '';
    nextTick(() => listEl.value?.querySelector(`[data-actions="${String(epic._id)}"]`)?.focus());
}

function saveEpic(epic, changes) {
    if (!Object.keys(changes).length) {
        closeEdit(epic);
        return;
    }
    saving.value = true;
    apiRequest('put', `/api/v2/epics/${epic._id}`, changes)
        .then((response) => {
            if (!ok(response)) return failed(response, 'Epics.save_failed');
            replaceEpic(response.data.data);
            closeEdit(epic);
            return null;
        })
        .catch((error) => failed(error?.response, 'Epics.save_failed'))
        .finally(() => { saving.value = false; });
}

/* The bar stays where it was dropped while the dates are written; a refused write puts it back. */
function saveDates(epic, dates) {
    const id = String(epic._id);
    if (savingDates.value.includes(id)) return;
    savingDates.value = [...savingDates.value, id];
    replaceEpic({ ...epic, ...dates });
    const putBack = (response) => {
        replaceEpic(epic);
        failed(response, 'Epics.save_failed');
        load();
    };
    apiRequest('put', `/api/v2/epics/${id}`, dates)
        .then((response) => (ok(response) ? replaceEpic(response.data.data) : putBack(response)))
        .catch((error) => putBack(error?.response))
        .finally(() => { savingDates.value = savingDates.value.filter((saved) => saved !== id); });
}

function setStatus(epic, select) {
    const status = select.value;
    // The select is not bound two-way, so a refused change has to be put back on screen by hand.
    const putBack = (response) => {
        select.value = epic.status || 'open';
        failed(response, 'Epics.save_failed');
    };
    apiRequest('put', `/api/v2/epics/${epic._id}`, { status })
        .then((response) => (ok(response) ? replaceEpic(response.data.data) : putBack(response)))
        .catch((error) => putBack(error?.response));
}

function setArchived(epic, archive) {
    apiRequest('post', `/api/v2/epics/${epic._id}/${archive ? 'archive' : 'restore'}`)
        .then((response) => {
            if (!ok(response)) return failed(response, 'Epics.save_failed');
            dropEpic(epic);
            return toast.success(t(archive ? 'Epics.archived_toast' : 'Epics.restored_toast', { name: epic.name }), TOAST);
        })
        .catch((error) => failed(error?.response, 'Epics.save_failed'));
}

function deleteEpic() {
    const epic = pendingDelete.value;
    if (!epic || deleting.value) return;
    deleting.value = true;
    apiRequest('delete', `/api/v2/epics/${epic._id}`)
        .then((response) => {
            if (!ok(response)) return failed(response, 'Epics.delete_failed');
            dropEpic(epic);
            pendingDelete.value = null;
            return null;
        })
        .catch((error) => failed(error?.response, 'Epics.delete_failed'))
        .finally(() => { deleting.value = false; });
}

/* Moves are shown at once and written one by one; a refused write reloads the list as the server has it. */
async function saveOrder(changes) {
    const byId = new Map(changes.map((change) => [change._id, change.sortIndex]));
    epics.value = epics.value.map((row) => (byId.has(String(row._id)) ? { ...row, sortIndex: byId.get(String(row._id)) } : row));
    moving = true;
    reloadAfterMove = false;
    try {
        for (const change of changes) {
            // eslint-disable-next-line no-await-in-loop
            const response = await apiRequest('put', `/api/v2/epics/${change._id}`, { sortIndex: change.sortIndex });
            if (!ok(response)) throw response;
        }
        return true;
    } catch (error) {
        failed(error?.response || error, 'Epics.reorder_failed');
        reloadAfterMove = true;
        return false;
    } finally {
        moving = false;
        if (reloadAfterMove) load();
    }
}

function reorder(epic, toIndex) {
    const changes = placeAt(sortEpics(epics.value, 'manual'), epic._id, toIndex);
    if (changes.length) saveOrder(changes);
}

function moveBy(epic, index, delta) {
    const to = index + delta;
    if (to < 0 || to >= shown.value.length) return;
    reorder(epic, to);
    // Moving a row up moves its DOM node, which drops the focus of the grip the key was pressed on.
    nextTick(() => listEl.value?.querySelector(`[data-grip="${String(epic._id)}"]`)?.focus());
}

function onDragStart(epic, event) {
    if (!movable.value) return;
    draggingId.value = String(epic._id);
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(epic._id));
    }
}

function onDragOver(event) {
    if (draggingId.value) event.preventDefault();
}

function onDrop(index, event) {
    event.preventDefault();
    const moved = epics.value.find((epic) => String(epic._id) === draggingId.value);
    draggingId.value = '';
    if (moved) reorder(moved, index);
}
</script>

<style scoped>
.ev { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--canvas); color: var(--ink); font: var(--text-small); }
.ev__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--hairline);
    background: var(--surface);
}
.ev__search { width: 200px; }
.ah-input.ev__pick { width: auto; }
.ev__archived { display: inline-flex; align-items: center; gap: 6px; margin: 0; color: var(--ink-2); cursor: pointer; }
.ev__spacer { flex: 1; }
.ev__create { display: flex; gap: 8px; padding: 10px 16px; border-bottom: 1px solid var(--hairline); background: var(--surface); }
.ev__create-input { flex: 1; }
.ev__list { flex: 1; min-height: 0; overflow: auto; container: epics / inline-size; }
.ev__head {
    display: grid;
    grid-template-columns: 24px 12px minmax(140px, 1fr) 120px 76px 150px 120px 130px 70px 36px;
    gap: 10px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--hairline);
    background: var(--surface-2);
}
.ev__head > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ev__note { padding: 16px; margin: 0; }
.ev__blank { flex: 1; display: grid; place-items: center; padding: 24px; }
.ev__blank-card { display: flex; flex-direction: column; align-items: center; gap: 10px; max-width: 420px; text-align: center; }
.ev__blank-title { margin: 0; font: var(--text-body); font-weight: var(--fw-title); color: var(--ink); }
.ev__blank-text { margin: 0; }

@media (max-width: 767px) {
    .ev__bar { padding: 8px 12px; }
    .ev__search { width: 100%; }
}
@container epics (max-width: 999px) {
    .ev__head { grid-template-columns: 24px 12px minmax(80px, 1fr) 110px 72px 48px 96px 96px 36px; }
    .ev__head-tasks { display: none; }
}
@container epics (max-width: 699px) {
    .ev__head { display: none; }
}
</style>
