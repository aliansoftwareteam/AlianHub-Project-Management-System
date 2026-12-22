import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const { apiRequest, assignOne, assignMany, openQuickCreate, perms, selected, clear, live, dropDownOpened } = vi.hoisted(() => ({
    apiRequest: vi.fn(),
    assignOne: vi.fn(),
    assignMany: vi.fn(),
    openQuickCreate: vi.fn(),
    perms: { create: true },
    selected: { value: [] },
    clear: vi.fn(),
    live: { ref: null, none: null },
    dropDownOpened: vi.fn(),
}));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/composable', () => ({ useCustomComposable: () => ({ checkPermission: () => perms.create }) }));
vi.mock('@/composable/useTaskSelection.js', () => ({ useTaskSelection: () => ({ selectedTaskIds: selected, clear }) }));
vi.mock('@/components/organisms/QuickCreateTask/quickCreateTask', () => ({ openQuickCreate }));
vi.mock('@/components/molecules/Epics/projectEpics', async () => {
    const { ref: vueRef } = await import('vue');
    live.ref = vueRef([]);
    live.none = vueRef(null);
    return {
        useProjectEpics: () => ({ live: live.ref, noEpicCount: live.none }),
    };
});
vi.mock('@/components/molecules/Epics/epicAssign', () => ({
    assignTaskToEpic: assignOne,
    assignTasksToEpic: assignMany,
    assignRefusal: (error) => error?.message || '',
}));

import EpicsSidePanel from '@/components/molecules/Epics/EpicsSidePanel.vue';

const DropDown = { methods: { open: dropDownOpened }, template: '<div data-menu-open><slot name="button" :triggerAttrs="{}" /><slot name="options" /></div>' };
const DropDownOption = { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' };
const openEpicsTab = vi.fn();
const PROJECT = { _id: 'p1', isGlobalPermission: true };
const EPICS = [
    { _id: 'e1', name: 'Checkout', color: '#3366ff', status: 'in_progress', taskCount: 4, completedCount: 1 },
    { _id: 'e2', name: 'Search', color: '#22aa66', status: 'done', taskCount: 2, completedCount: 2 },
];

let wrapper;
const mountPanel = (props = {}) => {
    wrapper = mount(EpicsSidePanel, {
        props: { projectData: PROJECT, ...props },
        attachTo: document.body,
        global: { stubs: { ShellIcon: true, DropDown, DropDownOption }, provide: { openEpicsTab } },
    });
    return wrapper;
};
const startDrag = (taskId) => {
    const row = document.createElement('div');
    row.setAttribute('data-task-nav', taskId);
    document.body.appendChild(row);
    row.dispatchEvent(new Event('dragstart', { bubbles: true }));
    row.remove();
};
const dropOn = async (id) => {
    const target = wrapper.find(`[data-panel-epic="${id}"]`);
    await target.trigger('dragover');
    await target.trigger('drop');
    await flushPromises();
};
const openMenu = async (id) => {
    await wrapper.find(`[data-panel-menu="${id}"]`).trigger('click');
    await flushPromises();
};
const menu = (id, action) => wrapper.find(`[data-panel-epic="${id}"] [data-action="${action}"]`);

beforeEach(() => {
    live.ref.value = EPICS;
    live.none.value = null;
    perms.create = true;
    selected.value = [];
    [apiRequest, assignOne, assignMany, openQuickCreate, clear, openEpicsTab, dropDownOpened].forEach((fn) => fn.mockReset());
    apiRequest.mockResolvedValue({ data: { status: true, data: {} } });
    assignOne.mockResolvedValue({});
    assignMany.mockResolvedValue({ changed: 2 });
});
afterEach(() => wrapper?.unmount());

describe('the epics panel', () => {
    it('lists "All tasks", the live epics with status and progress, then "No epic"', () => {
        mountPanel();
        expect(wrapper.find('[data-panel-all]').exists()).toBe(true);
        const rows = wrapper.findAll('[data-panel-epic]');
        expect(rows.map((row) => row.attributes('data-panel-epic'))).toEqual(['e1', 'e2', 'none']);
        expect(rows[0].text()).toContain('Checkout');
        expect(rows[0].text()).toContain('Epics.status_in_progress');
        expect(rows[0].text()).toContain('1/4');
        expect(wrapper.find('[data-panel-search]').exists()).toBe(false);
    });

    it('draws the first rows at once and the rest a batch a frame, ending with "No epic"', async () => {
        live.ref.value = Array.from({ length: 60 }, (_, i) => ({ _id: `e${i}`, name: `Epic ${i}`, status: 'open' }));
        mountPanel();
        expect(wrapper.findAll('[data-panel-epic]').length).toBeLessThan(61);
        await vi.waitFor(() => expect(wrapper.findAll('[data-panel-epic]')).toHaveLength(61));
        expect(wrapper.findAll('[data-panel-epic]').at(-1).attributes('data-panel-epic')).toBe('none');
    });

    it('shows the count of tasks in no epic once it is known', async () => {
        mountPanel();
        expect(wrapper.find('[data-no-epic-count]').exists()).toBe(false);
        live.none.value = 7;
        await wrapper.vm.$nextTick();
        expect(wrapper.find('[data-panel-epic="none"] [data-no-epic-count]').text()).toBe('7');
    });

    it('chooses an epic on a click and lets it go on a second click', async () => {
        mountPanel({ chosen: 'e2' });
        await wrapper.find('[data-panel-epic="e1"] .esp__entry').trigger('click');
        await wrapper.find('[data-panel-epic="e2"] .esp__entry').trigger('click');
        await wrapper.find('[data-panel-all]').trigger('click');
        await wrapper.find('[data-panel-epic="none"] .esp__entry').trigger('click');
        expect(wrapper.emitted('choose').map(([value]) => value)).toEqual(['e1', '', '', 'none']);
    });

    it('puts one dropped task in the epic, and takes it out on "No epic"', async () => {
        mountPanel();
        startDrag('t1');
        await dropOn('e1');
        startDrag('t1');
        await dropOn('none');
        expect(assignOne.mock.calls).toEqual([['t1', 'e1'], ['t1', null]]);
        expect(assignMany).not.toHaveBeenCalled();
    });

    it('puts every ticked task in the epic when a ticked one is dropped', async () => {
        selected.value = ['t1', 't2'];
        mountPanel();
        startDrag('t2');
        await dropOn('e2');
        expect(assignMany).toHaveBeenCalledWith(['t1', 't2'], 'e2');
        expect(clear).toHaveBeenCalled();
    });

    it('ignores a drag that did not start on a task', async () => {
        mountPanel();
        document.body.dispatchEvent(new Event('dragstart', { bubbles: true }));
        await dropOn('e1');
        expect(assignOne).not.toHaveBeenCalled();
    });

    it('creates an epic, a task in an epic, and marks an epic done', async () => {
        mountPanel();
        await wrapper.find('[data-panel-create]').setValue('Billing');
        await wrapper.find('form').trigger('submit');
        expect(wrapper.findAll('[data-menu-open]')).toHaveLength(0);
        await openMenu('e1');
        expect(dropDownOpened).toHaveBeenCalledTimes(1);
        await menu('e1', 'task').trigger('click');
        await menu('e1', 'done').trigger('click');
        await openMenu('e2');
        expect(wrapper.findAll('[data-menu-open]')).toHaveLength(1);
        expect(menu('e2', 'done').exists()).toBe(false);
        await menu('e2', 'edit').trigger('click');
        expect(apiRequest).toHaveBeenCalledWith('post', '/api/v2/epics', { name: 'Billing', projectId: 'p1', priority: 'medium', ownerUserId: 'user-1' });
        expect(apiRequest).toHaveBeenCalledWith('put', '/api/v2/epics/e1', { status: 'done' });
        expect(openQuickCreate).toHaveBeenCalledWith({ projectId: 'p1', epicId: 'e1' });
        expect(openEpicsTab).toHaveBeenCalledWith('e2', { edit: true });
    });

    it('lets a viewer filter and open, but not create, change or drop', async () => {
        perms.create = false;
        mountPanel();
        expect(wrapper.find('[data-panel-create]').exists()).toBe(false);
        await openMenu('e1');
        expect(['task', 'done', 'edit'].map((action) => menu('e1', action).exists())).toEqual([false, false, false]);
        await menu('e1', 'open').trigger('click');
        expect(openEpicsTab).toHaveBeenCalledWith('e1');
        startDrag('t1');
        await dropOn('e1');
        expect(assignOne).not.toHaveBeenCalled();
    });

    it('shows a search box past eight epics', () => {
        live.ref.value = Array.from({ length: 9 }, (_, i) => ({ _id: `e${i}`, name: `Epic ${i}` }));
        mountPanel();
        expect(wrapper.find('[data-panel-search]').exists()).toBe(true);
    });

    it('closes the sheet once something is chosen on a phone, and stays open on a wider screen', async () => {
        const phone = mountPanel({ phone: true });
        await phone.findAll('.esp__entry')[1].trigger('click');
        await phone.find('[data-panel-all]').trigger('click');
        expect(phone.emitted('choose').map(([value]) => value)).toEqual(['e1', '']);
        expect(phone.emitted('close')).toHaveLength(2);
        const wide = mountPanel();
        await wide.findAll('.esp__entry')[1].trigger('click');
        expect(wide.emitted('close')).toBeUndefined();
    });

    it('opens as a sheet with a backdrop on a phone', async () => {
        mountPanel({ phone: true });
        expect(wrapper.find('.esp--sheet').exists()).toBe(true);
        await wrapper.find('.esp-backdrop').trigger('click');
        expect(wrapper.emitted('close')).toHaveLength(1);
    });
});
