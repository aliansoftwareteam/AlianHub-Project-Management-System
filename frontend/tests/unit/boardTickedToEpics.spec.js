import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent, ref } from 'vue';

const { ticked } = vi.hoisted(() => ({ ticked: { value: 0 } }));
vi.mock('vuex', async (importOriginal) => ({ ...(await importOriginal()), useStore: () => ({ commit: vi.fn(), dispatch: vi.fn(), getters: {}, state: {} }) }));
vi.mock('@/store/index', () => ({ default: { commit: vi.fn(), dispatch: vi.fn(), getters: {}, state: {} } }));
vi.mock('@/services', () => ({ apiRequest: vi.fn() }));
vi.mock('@/views/Projects/helper', () => ({ useUpdateTasks: () => ({ updateTaskByGroup: vi.fn() }), taskListHelper: () => ({ getSprintTasks: () => Promise.resolve() }) }));
vi.mock('@/composable', () => ({ useCustomComposable: () => ({ checkPermission: () => true, checkApps: () => true }) }));
vi.mock('@/composable/useTaskSelection.js', () => ({
    useTaskSelection: () => ({ setActiveView: () => {}, setActiveProject: () => {}, count: ticked, groupState: () => 'none', toggleGroup: () => {} }),
}));
vi.mock('@/views/Projects/Kanban/useProjectAgents', () => ({ useProjectAgents: () => ({ start: () => {}, runFor: () => null, proposalFor: () => null }) }));
vi.mock('@/utils/TaskOperations', () => ({ default: {} }));
vi.mock('@/plugins/customFieldView/helper.js', () => ({ customField: () => ({ isCustomFields: () => false }) }));

import KanbanBoard from '@/views/Projects/Kanban/KanbanBoard.vue';

const Cards = defineComponent({ name: 'DragCards', props: ['list', 'group', 'sort', 'disabled'], template: '<div />' });
const column = { searchKey: 'statusKey', searchValue: 2, key: 2, name: 'Done', type: 'close', sprintId: 's1', tasksArray: [{ _id: 't1', id: 't1' }] };

let wrapper;
const board = ({ cards, panel }) => {
    ticked.value = cards;
    wrapper = mount(KanbanBoard, {
        props: { data: [column], group: 0, sprintId: 's1' },
        global: {
            provide: {
                selectedProject: ref({ _id: 'p1' }), showArchived: ref(false), $companyId: ref('c1'), $clientWidth: ref(1280),
                ...(panel === undefined ? {} : { epicsPanel: { open: ref(panel) } }),
            },
            stubs: { Draggable: Cards, BoardViewTaskCreateVue: true, BoardViewDisplayCardComponent: true },
        },
    });
    const { disabled, sort, group } = wrapper.findComponent(Cards).props();
    return { dragged: !disabled, sorted: sort, taken: group.put(null, null, { dataset: {} }) };
};
afterEach(() => wrapper?.unmount());

describe('dragging Board cards with some of them ticked', () => {
    it.each([undefined, false, true])('moves one card between columns, Epics panel open: %s', (panel) => {
        expect(board({ cards: 1, panel })).toEqual({ dragged: true, sorted: true, taken: true });
    });

    it.each([undefined, false])('leaves two ticked cards to the bulk bar, Epics panel open: %s', (panel) => {
        expect(board({ cards: 2, panel }).dragged).toBe(false);
    });

    it('lets two ticked cards be carried to the open Epics panel, while no column takes or sorts them', () => {
        expect(board({ cards: 2, panel: true })).toEqual({ dragged: true, sorted: false, taken: false });
    });
});
