import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref } from 'vue';
import { createStore } from 'vuex';

const epicsById = vi.hoisted(() => ({ value: new Map() }));
const openEpicsTab = vi.hoisted(() => vi.fn());
const access = vi.hoisted(() => ({ tagPermission: true, tagsApp: true }));
const composable = vi.hoisted(() => ({
    useCustomComposable: () => ({
        checkPermission: (path) => (path === 'task.task_tag' ? access.tagPermission : true),
        checkApps: (app) => (app === 'tags' ? access.tagsApp : true),
        makeUniqueId: () => 'id',
        debounce: (fn) => fn
    }),
    useConvertDate: () => ({ convertDateFormat: () => '' }),
    useGetterFunctions: () => ({ getUser: () => ({}), getTeam: () => ({}), getPriorities: () => [] })
}));
const taskOperations = vi.hoisted(() => ({ updateTags: vi.fn(() => Promise.resolve()) }));
vi.mock('@/composable', () => composable);
vi.mock('@/composable/index', () => composable);
vi.mock('@/composable/index.js', () => composable);
vi.mock('@/composable/commonFunction', () => ({ companyPrioritiesIcons: () => ({}), isBundledPriorityImage: () => true }));
vi.mock('@/composable/useTaskSelection.js', () => ({ useTaskSelection: () => ({ isSelected: () => false, selectFromEvent: vi.fn() }) }));
vi.mock('@/components/molecules/Home/useTimer', () => ({ useTimer: () => ({ timer: { active: null }, elapsedMs: { value: 0 }, isTracking: () => false }) }));
vi.mock('@/utils/assigneeOptions', () => ({ permittedAssignees: () => [], selfAssignable: () => [] }));
vi.mock('@/utils/TaskOperations', () => ({ default: taskOperations }));
vi.mock('@/views/Projects/helper', () => ({ useUpdateTasks: () => ({ updateTaskByGroup: vi.fn() }) }));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask: vi.fn() }));
vi.mock('@/components/molecules/Provenance/provenance', () => ({ isAgentWork: () => false }));
vi.mock('vue-router', () => ({ useRoute: () => ({ name: 'Project', params: {} }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@vuepic/vue-datepicker/dist/main.css', () => ({}));
vi.mock('@vuepic/vue-datepicker', () => ({ default: defineComponent({ name: 'VueDatePicker', setup: () => () => h('div') }) }));

vi.mock('@/components/molecules/Epics/projectEpics', async () => {
    return { projectEpics: () => ({ byId: epicsById }), useProjectEpics: () => ({ byId: epicsById }) };
});

import BoardCard from '@/views/Projects/Kanban/BoardViewDisplayCardComponent.vue';


const store = createStore({
    getters: {
        'settings/companyUsers': () => [],
        'settings/designations': () => [],
        'settings/companyOwnerDetail': () => ({ userId: 'u1' }),
        'settings/companyDateFormat': () => ({ dateFormat: 'DD/MM/YYYY' }),
        'users/myCounts': () => ({ data: {} })
    }
});
const ButtonOnlyDropDown = { name: 'DropDown', template: '<div><slot name="button" /></div>' };

const mountCard = ({ tagsArray = [], archived = false, points = null, cardFields = [], customField = {}, epicId = null } = {}) => mount(BoardCard, {
    props: {
        data: { _id: 't1', TaskName: 'Tag the release notes', AssigneeUserId: [], Task_Priority: 'HIGH', deletedStatusKey: 0, sprintId: 's1', tagsArray, points, customField, epicId },
        groupValue: 0,
        isSubTask: false
    },
    global: {
        plugins: [store],
        provide: {
            showArchived: ref(archived),
            toggleTaskDetail: vi.fn(),
            selectedProject: ref({ _id: 'p1', isGlobalPermission: true, viewColumn: [], tagsArray: [] }),
            searchedTask: ref(false),
            taskCollapsed: ref(true),
            boardCardFields: ref(cardFields),
            $dateFormat: ref('DD/MM/YYYY'),
            openEpicsTab
        },
        stubs: {
            DropDown: ButtonOnlyDropDown,
            DropDownOption: true,
            Assignee: true,
            Priority: true,
            DueDateCompo: true,
            ProvenanceBadge: true,
            BoardViewTaskCreate: true,
            ConfirmationSidebar: true,
            ConvertToSubTaskSidebar: true,
            ConvertToList: true,
            InputText: true,
            SpinnerComp: true
        }
    }
});

const mountSettled = async (options) => {
    const wrapper = mountCard(options);
    await flushPromises();
    return wrapper;
};

const EPICS = [
    { _id: 'e1', name: 'Checkout revamp', color: '#2f3990', deletedStatusKey: 0 },
    { _id: 'e2', name: 'Old billing', color: '', deletedStatusKey: 2 }
];

describe('board card epic chip (task 128 R14)', () => {
    beforeEach(() => {
        epicsById.value = new Map(EPICS.map((epic) => [epic._id, epic]));
        openEpicsTab.mockClear();
    });

    it('shows the epic once Epic is among the card fields', async () => {
        expect((await mountSettled({ epicId: 'e1' })).find('.card-epic').exists()).toBe(false);
        const shown = await mountSettled({ epicId: 'e1', cardFields: [{ id: 'epic' }] });
        expect(shown.get('.card-epic').text()).toBe('Checkout revamp');
    });

    it('shows no chip for a task without an epic, or with an epic the project no longer has', async () => {
        expect((await mountSettled({ cardFields: [{ id: 'epic' }] })).find('.card-epic').exists()).toBe(false);
        expect((await mountSettled({ epicId: 'gone', cardFields: [{ id: 'epic' }] })).find('.card-meta').exists()).toBe(false);
    });

    it('shows an archived epic too, marked as archived', async () => {
        const wrapper = await mountSettled({ epicId: 'e2', cardFields: [{ id: 'epic' }] });
        expect(wrapper.get('.card-epic').classes()).toContain('tcc-epic--archived');
    });

    it('opens the epic on click without opening the task', async () => {
        const wrapper = await mountSettled({ epicId: 'e1', cardFields: [{ id: 'epic' }] });
        await wrapper.get('.card-epic').trigger('click');
        expect(openEpicsTab).toHaveBeenCalledWith('e1');
    });
});
