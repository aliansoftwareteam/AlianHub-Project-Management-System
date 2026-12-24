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
            <button type="button" class="epic-row__name" :title="$t('Epics.open_epic', { name: epic.name })" @click="$emit('open')">{{ epic.name }}</button>
            <span class="epic-row__cell epic-row__status">
                <EpicStatus :epic="epic" :editable="canEdit && !archived" @change="$emit('status', $event)" />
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
import AvatarImage from '@/components/atom/AvatarImage/AvatarImage.vue';
import DropDown from '@/components/molecules/DropDown/DropDown.vue';
import DropDownOption from '@/components/molecules/DropDownOption/DropDownOption.vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';
import EpicForm from './EpicForm.vue';
import EpicStatus from './EpicStatus.vue';
import { PRIORITY_CHIPS, datesOf, isArchivable, progressOf } from './epicList';
import { useEpicPeople } from './epicPeople';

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
defineEmits(['open', 'edit', 'save', 'cancel', 'status', 'archive', 'archiveRefused', 'restore', 'delete', 'move']);

const { t } = useI18n();
const { personOf } = useEpicPeople();

const progress = computed(() => progressOf(props.epic));
const archivable = computed(() => isArchivable(props.epic));
const colorStyle = computed(() => (props.epic.color ? { '--epic-color': props.epic.color } : null));

const owner = computed(() => personOf(props.epic.ownerUserId) || { id: '', name: t('Epics.unassigned'), image: '', initial: '' });

const dates = computed(() => datesOf(props.epic, t));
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
.epic-row__menu-off { color: var(--ink-2); opacity: .55; }
.epic-row__grip { grid-column: 1; padding: 0; color: var(--ink-2); cursor: grab; }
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
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: start;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--text-body);
    font-weight: var(--fw-title);
}
.epic-row__name:hover { text-decoration: underline; }
.epic-row__name:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: 4px; }
.epic-row__cell { min-width: 0; display: flex; align-items: center; gap: 6px; }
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
