<template>
    <div class="epic-row" :class="{ 'is-editing': editing, 'is-dragging': dragging }" :style="colorStyle" role="listitem">
        <EpicForm
            v-if="editing"
            :epic="epic"
            :projectData="projectData"
            :busy="busy"
            @save="$emit('save', $event)"
            @cancel="$emit('cancel')"
        />
        <template v-else>
            <button
                v-if="movable"
                type="button"
                class="ah-btn ah-btn--ghost ah-btn--sm epic-row__grip"
                :data-grip="String(epic._id)"
                :title="$t('Epics.reorder_hint')"
                :aria-label="$t('Epics.reorder', { name: epic.name })"
                @keydown.up.prevent="$emit('move', -1)"
                @keydown.down.prevent="$emit('move', 1)"
            >
                <ShellIcon name="grip" :size="14" />
            </button>
            <span class="epic-row__dot" aria-hidden="true"></span>
            <span class="epic-row__name" :title="epic.name">{{ epic.name }}</span>
            <span class="epic-row__cell epic-row__status">
                <select
                    v-if="canEdit && !archived"
                    :value="status"
                    class="epic-row__status-select"
                    :class="'is-' + status"
                    :aria-label="$t('Epics.status_of', { name: epic.name })"
                    @change="$emit('status', $event.target)"
                >
                    <option v-for="value in EPIC_STATUSES" :key="value" :value="value">{{ $t(`Epics.status_${value}`) }}</option>
                </select>
                <span v-else class="ah-chip ah-chip--sm" :class="STATUS_CHIPS[status]">{{ $t(`Epics.status_${status}`) }}</span>
            </span>
            <span class="epic-row__cell epic-row__priority">
                <span v-if="epic.priority" class="ah-chip ah-chip--sm" :class="PRIORITY_CHIPS[epic.priority]">{{ $t(`Epics.priority_${epic.priority}`) }}</span>
            </span>
            <span class="epic-row__cell epic-row__owner" :title="owner.name">
                <span v-if="owner.id" class="ah-avatar ah-avatar--sm" aria-hidden="true">
                    <AvatarImage :src="owner.image">{{ owner.initial }}</AvatarImage>
                </span>
                <span class="epic-row__owner-name" :class="{ 'ah-muted': !owner.id }">{{ owner.name }}</span>
            </span>
            <span class="epic-row__cell epic-row__dates ah-small">{{ dates }}</span>
            <span class="epic-row__cell epic-row__progress" :title="$t('Epics.progress_of', { done: epic.completedCount || 0, total: epic.taskCount || 0 })">
                <span class="epic-row__bar" aria-hidden="true"><span class="epic-row__fill" :style="{ width: progress + '%' }"></span></span>
                <span class="ah-small epic-row__count">{{ epic.completedCount || 0 }}/{{ epic.taskCount || 0 }}</span>
            </span>
            <span class="epic-row__cell epic-row__tasks ah-small">{{ $t('Epics.task_count', { n: epic.taskCount || 0 }, epic.taskCount || 0) }}</span>
            <span class="epic-row__cell epic-row__menu">
                <DropDown v-if="canEdit" mode="menu" themed :title="$t('Epics.actions_for', { name: epic.name })">
                    <template #button="{ triggerAttrs }">
                        <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :data-actions="String(epic._id)" :aria-label="$t('Epics.actions_for', { name: epic.name })" v-bind="triggerAttrs">
                            <ShellIcon name="dots" :size="15" />
                        </button>
                    </template>
                    <template #options>
                        <DropDownOption v-if="!archived" @click="$emit('edit')">
                            <span class="ah-menu-row">{{ $t('Epics.edit') }}</span>
                        </DropDownOption>
                        <DropDownOption v-if="archived" @click="$emit('restore')">
                            <span class="ah-menu-row">{{ $t('Epics.restore') }}</span>
                        </DropDownOption>
                        <DropDownOption v-else-if="archivable" @click="$emit('archive')">
                            <span class="ah-menu-row">{{ $t('Epics.archive') }}</span>
                        </DropDownOption>
                        <DropDownOption v-else @click="$emit('archiveRefused')">
                            <span class="ah-menu-row epic-row__menu-off">{{ $t('Epics.archive') }}</span>
                        </DropDownOption>
                        <DropDownOption @click="$emit('delete')">
                            <span class="ah-menu-row ah-menu-row--danger">{{ $t('Epics.delete') }}</span>
                        </DropDownOption>
                    </template>
                </DropDown>
            </span>
        </template>
    </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useGetterFunctions } from '@/composable';
import AvatarImage from '@/components/atom/AvatarImage/AvatarImage.vue';
import DropDown from '@/components/molecules/DropDown/DropDown.vue';
import DropDownOption from '@/components/molecules/DropDownOption/DropDownOption.vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import EpicForm from './EpicForm.vue';
import { EPIC_STATUSES, isArchivable, progressOf } from './epicList';

defineOptions({ name: 'EpicRow' });

const props = defineProps({
    epic: { type: Object, required: true },
    projectData: { type: Object, required: true },
    canEdit: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
    movable: { type: Boolean, default: false },
    editing: { type: Boolean, default: false },
    dragging: { type: Boolean, default: false },
    busy: { type: Boolean, default: false },
});
defineEmits(['edit', 'save', 'cancel', 'status', 'archive', 'archiveRefused', 'restore', 'delete', 'move']);

const STATUS_CHIPS = { open: '', in_progress: 'ah-chip--warn', done: 'ah-chip--ok', cancelled: 'ah-chip--automation' };
const PRIORITY_CHIPS = { low: 'ah-chip--automation', medium: 'ah-chip--brand', high: 'ah-chip--danger' };

const { t } = useI18n();
const { getUser } = useGetterFunctions();

const status = computed(() => props.epic.status || 'open');
const progress = computed(() => progressOf(props.epic));
const archivable = computed(() => isArchivable(props.epic));
const colorStyle = computed(() => (props.epic.color ? { '--epic-color': props.epic.color } : null));

const owner = computed(() => {
    const id = String(props.epic.ownerUserId || '');
    const user = id ? getUser(id) : null;
    if (!id || !user) return { id: '', name: t('Epics.unassigned'), image: '', initial: '' };
    const name = user.Employee_Name || '';
    return { id, name, image: user.Employee_profileImageURL || '', initial: (name.trim().charAt(0) || '?').toUpperCase() };
});

const dayOf = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
};
const dates = computed(() => {
    const start = dayOf(props.epic.startDate);
    const due = dayOf(props.epic.dueDate);
    if (start && due) return t('Epics.date_range', { start, due });
    if (due) return t('Epics.due_on', { due });
    if (start) return t('Epics.starts_on', { start });
    return '';
});
</script>

<style scoped>
.epic-row {
    display: grid;
    grid-template-columns: 24px 12px minmax(140px, 1fr) 120px 76px 150px 120px 130px 70px 36px;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 4px 12px;
    border-bottom: 1px solid var(--hairline);
    background: var(--surface);
    color: var(--ink);
}
.epic-row:hover { background: var(--surface-hover); }
.epic-row.is-editing { display: block; padding: 4px 16px; }
.epic-row.is-dragging { opacity: .5; }
.epic-row__menu-off { color: var(--ink-3); }
.epic-row__grip { grid-column: 1; padding: 0; color: var(--ink-3); cursor: grab; }
.epic-row__dot {
    grid-column: 2;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--epic-color, var(--agent));
}
.epic-row__name {
    grid-column: 3;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--text-body);
    font-weight: var(--fw-title);
}
.epic-row__cell { min-width: 0; display: flex; align-items: center; gap: 6px; }
.epic-row__status-select {
    max-width: 100%;
    border: 1px solid var(--hairline);
    border-radius: 12px;
    padding: 2px 6px;
    font-size: var(--fs-xs);
    background: var(--surface);
    color: var(--ink);
    cursor: pointer;
}
.epic-row__status-select.is-open { color: var(--ink-label); }
.epic-row__status-select.is-in_progress { color: var(--warn-ink); border-color: var(--warn); background: var(--warn-bg); }
.epic-row__status-select.is-done { color: var(--ok-ink); border-color: var(--ok); background: var(--ok-bg); }
.epic-row__status-select.is-cancelled { color: var(--ink-2); background: var(--fill); }
.epic-row__owner-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-sm); }
.epic-row__dates { white-space: nowrap; color: var(--ink-2); }
.epic-row__bar { flex: 1; height: 6px; border-radius: 3px; background: var(--fill); overflow: hidden; }
.epic-row__fill { display: block; height: 100%; border-radius: 3px; background: var(--epic-color, var(--agent)); transition: width .2s; }
.epic-row__count, .epic-row__tasks { white-space: nowrap; color: var(--ink-2); }
.epic-row__menu { justify-content: flex-end; }

/* Sized by the list, not the window: beside the app rail and the project tree a laptop leaves the list far narrower than the screen. */
@container epics (max-width: 999px) {
    .epic-row { grid-template-columns: 24px 12px minmax(80px, 1fr) 110px 72px 48px 96px 96px 36px; }
    .epic-row__owner-name, .epic-row__tasks { display: none; }
}
@container epics (max-width: 699px) {
    .epic-row {
        grid-template-columns: 24px 12px minmax(0, 1fr) auto 36px;
        grid-template-areas: "grip dot name status menu" ". . progress progress progress" ". . owner priority priority" ". . dates dates dates";
        row-gap: 4px;
        padding: 8px 12px;
    }
    .epic-row__grip { grid-area: grip; }
    .epic-row__dot { grid-area: dot; }
    .epic-row__name { grid-area: name; }
    .epic-row__status { grid-area: status; }
    .epic-row__menu { grid-area: menu; }
    .epic-row__progress { grid-area: progress; }
    .epic-row__owner { grid-area: owner; }
    .epic-row__owner-name { display: inline; }
    .epic-row__priority { grid-area: priority; justify-content: flex-end; }
    .epic-row__dates { grid-area: dates; }
    .epic-row__dates:empty { display: none; }
}
</style>
