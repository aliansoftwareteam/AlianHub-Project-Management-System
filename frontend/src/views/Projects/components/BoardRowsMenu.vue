<template>
    <template v-if="lanes">
        <DropDown mode="menu" id="board_rows" themed :title="$t('Projects.rows')" :zIndex="zIndex">
            <template #button="{ triggerAttrs }">
                <button ref="trigger" type="button" class="pft__ctl pft__pill" :class="{ 'is-active': lanes.active.value }" :title="unused ? reason : $t('Projects.rows')" :aria-label="label" :aria-describedby="unused ? 'board_rows_reason' : undefined" data-test="board-rows" v-bind="triggerAttrs">
                    <ShellIcon name="layers" :size="14" />
                    <span class="pft__group-label">{{ label }}</span>
                </button>
            </template>
            <template #options>
                <DropDownOption
                    v-for="choice in LANE_BY"
                    :key="choice"
                    role="menuitemradio"
                    :aria-checked="String(choice === lanes.laneBy.value)"
                    :aria-disabled="lanes.isColumns(choice) ? 'true' : undefined"
                    :title="lanes.isColumns(choice) ? reason : undefined"
                    :data-rows-choice="choice"
                    @click="lanes.isColumns(choice) || run(() => lanes.choose(choice))"
                >
                    <div class="pft__group-option">
                        <ShellIcon :name="choice === lanes.laneBy.value ? 'check' : ICONS[choice]" :size="12" />
                        <span>{{ $t(`Projects.rows_${choice}`) }}</span>
                        <span v-if="lanes.isColumns(choice)" class="pft__rows-used">{{ columns ? $t('Projects.rows_in_columns') : $t('Projects.rows_in_groups') }}</span>
                    </div>
                </DropDownOption>
                <template v-if="lanes.active.value">
                    <div class="ah-pop__sep" role="separator"></div>
                    <DropDownOption data-rows-action="collapse" @click="run(lanes.foldAll)"><span>{{ $t('Projects.rows_collapse_all') }}</span></DropDownOption>
                    <DropDownOption data-rows-action="expand" @click="run(lanes.openAll)"><span>{{ $t('Projects.rows_expand_all') }}</span></DropDownOption>
                </template>
            </template>
        </DropDown>
        <span v-if="unused" id="board_rows_reason" :class="showReason ? 'pft__rows-reason' : 'ah-sr-only'">{{ reason }}</span>
    </template>
</template>

<script setup>
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { LANE_BY } from "@viewSettings";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import DropDown from "@/components/molecules/DropDown/DropDown.vue";
import DropDownOption from "@/components/molecules/DropDownOption/DropDownOption.vue";
import { useBoardLanes } from "@/views/Projects/composables/boardLaneState";

const ICONS = { none: "minimize", assignee: "user", epic: "layers", priority: "flag" };

const props = defineProps({
    zIndex: { type: Number, default: 7 },
    /** A phone shows no tooltip, so there the reason is written beside the button. */
    showReason: { type: Boolean, default: false },
    /** Whether "Group by" makes columns (the Board) or groups inside a row (the List, the Table). */
    columns: { type: Boolean, default: true }
});

const { t } = useI18n();
const lanes = useBoardLanes();
const trigger = ref(null);
const label = computed(() => (lanes.laneBy.value === "none" ? t("Projects.rows") : t("Projects.rows_by", { name: t(`Projects.rows_${lanes.laneBy.value}`) })));

const reason = computed(() => (props.columns ? t("Projects.rows_same_as_columns") : t("Projects.rows_same_as_groups")));
const unused = computed(() => lanes.isColumns(lanes.laneBy.value));

const run = (action) => {
    action();
    trigger.value?.click();
};
</script>
