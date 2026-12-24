import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { defineComponent, h, nextTick, reactive, ref } from 'vue';

const { rights, updateTaskByGroup, apiRequest } = vi.hoisted(() => ({ rights: new Set(), updateTaskByGroup: vi.fn(), apiRequest: vi.fn() }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ checkPermission: (path) => rights.has(path), debounce: (fn) => fn }),
    useGetterFunctions: () => ({ getUser: () => ({ id: 'u1', Employee_Name: 'Priya' }) }),
}));
vi.mock('@/views/Projects/helper.js', () => ({
    taskListHelper: () => ({ getSprintTasks: vi.fn(() => Promise.resolve()) }),
    useUpdateTasks: () => ({ updateTaskByGroup }),
}));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/molecules/Epics/epicsChanged', () => ({ useEpicsChanged: () => {} }));
vi.mock('@/views/Projects/ListView/useProjectAgentActivity.js', () => ({
    useProjectAgentActivity: () => ({ runFor: () => null, proposalFor: () => null, load: () => {} }),
}));

import ListGroup from '@/views/Projects/ListView/ListGroup.vue';
import EpicPicker from '@/components/molecules/Epics/EpicPicker.vue';
import { closeTopEscapeLayer } from '@/composable/useEscapeLayer';
import { epicGroups } from '@/views/Projects/composables/epicGroups';
import { MANUAL } from '@/views/Projects/composables/viewSort';

const PID = '6a0000000000000000000001';
const SPRINT = '6b0000000000000000000001';
const EPIC = '6c0000000000000000000001';
let wrapper;

beforeEach(() => {
    rights.clear();
    updateTaskByGroup.mockReset().mockResolvedValue(true);
    apiRequest.mockReset().mockResolvedValue({ data: [] });
});
afterEach(() => wrapper?.unmount());

describe('a List grouped by epic', () => {
    const OTHER = '6c0000000000000000000002';
    const [from, to] = epicGroups({ live: [{ _id: EPIC, name: 'From' }, { _id: OTHER, name: 'To' }] });
    const Draggable = defineComponent({
        props: ['list', 'disabled'],
        emits: ['change'],
        setup: (props, { slots }) => () => h('div', { class: 'drag', 'data-disabled': String(Boolean(props.disabled)) }, props.list.map((element) => slots.item({ element }))),
    });
    const Row = defineComponent({ props: ['data'], setup: (props) => () => h('i', { class: 'row' }, props.data._id) });

    const open = () => {
        const sprint = reactive({ tasks: [{ _id: 't1', ProjectID: PID, sprintId: SPRINT, epicId: EPIC, deletedStatusKey: 0, isParentTask: true }], found: {}, totals: {} });
        const store = createStore({
            state: { taskSelection: { selectedTaskIds: [], lastAnchorId: null, activeView: 'list' } },
            getters: { 'projectData/tasks': () => ({ [PID]: { [SPRINT]: sprint } }), 'projectData/searchedTasks': () => [], 'settings/companyPriority': () => [] },
        });
        const props = { sprint: { id: SPRINT }, project: { _id: PID, taskStatusData: [] }, groupType: 'epicId' };
        const Both = defineComponent(() => () => [h(ListGroup, { ...props, item: from }), h(ListGroup, { ...props, item: to })]);
        wrapper = mount(Both, {
            global: {
                plugins: [store],
                provide: { searchedTask: ref(false), showArchived: ref(false), taskCollapsed: ref(true), listSort: ref(MANUAL), listRefusedDrops: ref(0) },
                stubs: { draggable: Draggable, ListRow: Row, CreateTask: true },
            },
        });
        return wrapper.findAllComponents(Draggable);
    };
    const shown = (lists) => lists.map((list) => list.findAll('.row').map((row) => row.text()));
    const drop = async ([source, target]) => {
        const [element] = source.props('list').splice(0, 1);
        target.props('list').push(element);
        await nextTick();
        expect(shown([source, target])).toEqual([[], ['t1']]);
        target.vm.$emit('change', { added: { element, newIndex: 0 } });
    };

    it('puts a row back in its own group when the drop is refused', async () => {
        rights.add('task.task_create');
        const lists = open();
        updateTaskByGroup.mockRejectedValue(new Error('This epic is archived.'));
        expect(shown(lists)).toEqual([['t1'], []]);
        await drop(lists);
        await flushPromises();
        expect(updateTaskByGroup).toHaveBeenCalledTimes(1);
        expect(shown(lists)).toEqual([['t1'], []]);
    });

    it('can be dragged by someone who may create tasks, not by someone who may only change statuses', () => {
        rights.add('task.task_create');
        expect(open()[0].attributes('data-disabled')).toBe('false');
        wrapper.unmount();
        rights.clear();
        rights.add('task.task_status');
        expect(open()[0].attributes('data-disabled')).toBe('true');
    });
});

describe('the epic of a task in its panel', () => {
    const open = async (props = {}) => {
        apiRequest.mockImplementation((method) => Promise.resolve({ data: method === 'get' ? { status: true, data: [{ _id: EPIC, name: 'Checkout' }, { _id: 'e2', name: 'Billing' }] } : { status: true } }));
        wrapper = mount(EpicPicker, { props: { task: { _id: 't1', ProjectID: PID, epicId: EPIC }, canEdit: true, ...props }, attachTo: document.body, global: { provide: { $userId: ref('u1') } } });
        await flushPromises();
    };

    it('is only shown to someone who may not change it', async () => {
        await open({ canEdit: false });
        expect(wrapper.text()).toContain('Checkout');
        expect(wrapper.find('button').exists()).toBe(false);
    });

    it('is picked with buttons, and gives the focus back', async () => {
        await open();
        await wrapper.get('.epic-picker__current').trigger('click');
        const rows = wrapper.findAll('button.epic-picker__row');
        expect(rows.map((row) => row.attributes('aria-pressed'))).toEqual(['true', 'false', undefined]);
        await rows[1].trigger('click');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('post', '/api/v2/epics/assign', expect.objectContaining({ taskId: 't1', epicId: 'e2' }));
        expect(wrapper.get('.epic-picker__current').text()).toBe('Billing');
        expect(document.activeElement).toBe(wrapper.get('.epic-picker__current').element);
    });

    it('closes its list on Escape before the panel does', async () => {
        await open();
        await wrapper.get('.epic-picker__current').trigger('click');
        expect(closeTopEscapeLayer()).toBe(true);
        await flushPromises();
        expect(wrapper.find('.epic-picker__panel').exists()).toBe(false);
        expect(closeTopEscapeLayer()).toBe(false);
    });
});
