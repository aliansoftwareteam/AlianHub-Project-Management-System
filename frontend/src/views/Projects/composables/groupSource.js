import { computed, watch } from 'vue';
import { useStore } from 'vuex';
import { AGENT_WORK_GROUP, EPIC_GROUP } from '@viewSettings';
import { customFieldIdOf } from './customFieldQuery';
import { agentWorkIn } from './agentWork';
import { useProjectEpics } from '@/components/molecules/Epics/projectEpics';

const BY_STATUS = 0;

/* What a task view builds its groups from: the project's statuses, the field it is grouped by, the agents at
 * work in the project, or its epics. The project in the store is replaced whenever it is read again (a fetch, or
 * `projectChanged` in liveProjects.js), an agent takes a task or lets it go, and a view builds its groups once,
 * so it has to be told when what it built them from is no longer what holds. */
const epicSource = (epic) => [String(epic._id), epic.name, epic.color, epic.sortIndex];

export function groupSourceOf(grouped, project, fields, epics) {
    if (grouped === BY_STATUS) return JSON.stringify(project?.taskStatusData || []);
    if (grouped === AGENT_WORK_GROUP) return JSON.stringify(agentWorkIn(project?._id));
    if (grouped === EPIC_GROUP) return JSON.stringify([(epics?.live || []).map(epicSource), (epics?.archived || []).map(epicSource)]);
    const fieldId = customFieldIdOf(grouped);
    if (!fieldId) return '';
    return JSON.stringify((fields || []).find((field) => String(field?._id) === fieldId) || null);
}

/* Another project or another grouping is a different view, which each view already rebuilds for. */
export function useGroupSource(project, grouped, rebuild) {
    const { getters } = useStore();
    const epics = useProjectEpics(() => grouped() === EPIC_GROUP);
    const source = computed(() => groupSourceOf(grouped(), project.value, getters['settings/finalCustomFields'], { live: epics.live.value, archived: epics.archived.value }));
    watch(() => [String(project.value?._id || ''), String(grouped()), source.value], ([id, group, now], [oldId, oldGroup, before]) => {
        if (id && id === oldId && group === oldGroup && now !== before) rebuild();
    });
    return source;
}
