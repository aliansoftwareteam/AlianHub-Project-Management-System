import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, nextTick, ref } from 'vue';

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
    dropDownOpened.mockClear();
    await wrapper.find(`[data-panel-menu="${id}"]`).trigger('click');
    await vi.waitFor(() => expect(dropDownOpened).toHaveBeenCalledTimes(1));
};
const drawnEpics = () => wrapper.findAll('[data-panel-epic]').map((row) => row.attributes('data-panel-epic'));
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
afterEach(() => {
    wrapper?.unmount();
    vi.unstubAllGlobals();
});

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

    it('opens the menu of an epic once the click on its button is over, or that click would shut it', async () => {
        mountPanel();
        await wrapper.find('[data-panel-menu="e1"]').trigger('click');
        expect(wrapper.findAll('[data-menu-open]')).toHaveLength(1);
        expect(dropDownOpened).not.toHaveBeenCalled();
        await vi.waitFor(() => expect(dropDownOpened).toHaveBeenCalledTimes(1));
    });

    describe('with more than eight epics', () => {
        const nine = () => Array.from({ length: 9 }, (_, i) => ({ _id: `e${i}`, name: `Epic ${i}` }));
        const box = () => wrapper.find('[data-panel-search]');
        beforeEach(async () => {
            live.ref.value = nine();
            mountPanel();
            await box().setValue('Epic 3');
        });

        it('has a search box', () => {
            expect(drawnEpics()).toEqual(['e3', 'none']);
        });

        it('forgets the search, and a half-typed name, in another project', async () => {
            await wrapper.find('[data-panel-create]').setValue('Bill');
            live.ref.value = nine();
            await wrapper.setProps({ projectData: { ...PROJECT, _id: 'p2' } });
            expect(box().element.value).toBe('');
            expect(wrapper.find('[data-panel-create]').element.value).toBe('');
            expect(drawnEpics()).toHaveLength(10);
        });

        it('shows every epic again when the box goes with a search still in it', async () => {
            live.ref.value = nine().slice(0, 8);
            await nextTick();
            expect(box().exists()).toBe(false);
            expect(drawnEpics()).toHaveLength(9);
        });
    });

    it('closes the sheet once something is chosen on a phone, and stays open on a wider screen', async () => {
        const phone = mountPanel({ phone: true });
        await phone.findAll('.esp__entry')[1].trigger('click');
        await phone.find('[data-panel-all]').trigger('click');
        expect(phone.emitted('choose').map(([value]) => value)).toEqual(['e1', '']);
        expect(phone.emitted('close')).toHaveLength(2);
        phone.unmount();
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

    it('starts where the view starts, as the toolbars above it come and grow', async () => {
        const observers = [];
        vi.stubGlobal('ResizeObserver', class {
            constructor(callback) { this.callback = callback; this.seen = new Set(); observers.push(this); }
            observe(element) { this.seen.add(element); }
            disconnect() { this.seen.clear(); }
        });
        const Page = defineComponent({
            components: { EpicsSidePanel },
            setup: () => ({ project: PROJECT, saved: ref(false) }),
            template: '<div><div data-bar /><div v-if="saved" data-saved /><div class="epics-panel-view" /><EpicsSidePanel :projectData="project" /></div>',
        });
        wrapper = mount(Page, { attachTo: document.body, global: { stubs: { ShellIcon: true, DropDown, DropDownOption }, provide: { openEpicsTab } } });
        let viewTop = 0;
        Object.defineProperty(wrapper.find('.epics-panel-view').element, 'offsetTop', { get: () => viewTop });
        const grows = async (selector, by) => {
            viewTop += by;
            const { element } = wrapper.find(selector);
            observers.filter(({ seen }) => seen.has(element)).forEach(({ callback }) => callback([]));
            await nextTick();
            return wrapper.find('.esp').element.style.top;
        };
        expect(await grows('[data-bar]', 41)).toBe('41px');
        wrapper.vm.saved = true;
        await flushPromises();
        expect(await grows('[data-saved]', 36)).toBe('77px');
        expect(await grows('[data-bar]', 34)).toBe('111px');
    });
});

describe('a List row or Board card dragged onto the panel', () => {
    let groups;
    const item = (id) => {
        const element = document.createElement('div');
        element.setAttribute('data-draggable', 'true');
        element.setAttribute('data-task-nav', id);
        return element;
    };
    const ids = () => groups.map((group) => [...group.children].map((element) => element.getAttribute('data-task-nav')));
    /* The drag library puts the row in each group it crosses, so it is in the second one when it reaches the panel. */
    const dragAcross = (id) => {
        const row = document.querySelector(`[data-task-nav="${id}"]`);
        row.dispatchEvent(new Event('dragstart', { bubbles: true }));
        groups[1].prepend(row);
        return row;
    };

    beforeEach(() => {
        groups = [['t1', 't2', 't3'], ['t4']].map((rows) => {
            const group = document.createElement('div');
            group.append(...rows.map(item));
            document.body.append(group);
            return group;
        });
    });
    afterEach(() => groups.forEach((group) => group.remove()));

    it.each(['t1', 't2', 't3'])('goes back to its own place on the way in, so its status stays: %s', async (id) => {
        mountPanel();
        dragAcross(id);
        expect(ids()[1]).toEqual([id, 't4']);
        await dropOn('e1');
        expect(ids()).toEqual([['t1', 't2', 't3'], ['t4']]);
        expect(assignOne).toHaveBeenCalledWith(id, 'e1');
    });

    it('goes back too over the parts that take no drop, and for someone who may not change epics', async () => {
        perms.create = false;
        mountPanel();
        dragAcross('t2');
        await wrapper.find('.esp__title').trigger('dragover');
        expect(ids()).toEqual([['t1', 't2', 't3'], ['t4']]);
        expect(assignOne).not.toHaveBeenCalled();
    });

    describe('by a finger, which sends no drag events', () => {
        let under;
        const library = (name, row) => {
            const event = new Event(name, { bubbles: true });
            event.item = row;
            row.parentElement.dispatchEvent(event);
        };
        const carry = (id) => {
            const row = document.querySelector(`[data-task-nav="${id}"]`);
            library('start', row);
            groups[1].prepend(row);
            return row;
        };
        const moveOver = (element) => {
            under = element;
            const event = new Event('touchmove', { bubbles: true });
            event.touches = [{ clientX: 1, clientY: 1 }];
            document.body.dispatchEvent(event);
        };
        const entry = (id) => wrapper.find(`[data-panel-epic="${id}"] .esp__name`).element;

        beforeEach(() => { document.elementFromPoint = () => under; });
        afterEach(() => { delete document.elementFromPoint; });

        it('joins the epic it is let go on and goes back to its own place', async () => {
            mountPanel();
            const row = carry('t2');
            moveOver(entry('e1'));
            await nextTick();
            expect(wrapper.find('[data-panel-epic="e1"]').classes()).toContain('is-over');
            library('end', row);
            await flushPromises();
            expect(ids()).toEqual([['t1', 't2', 't3'], ['t4']]);
            expect(assignOne.mock.calls).toEqual([['t2', 'e1']]);
        });

        it('takes a mouse where the library sends no drag events, with the ticked tasks of the view', async () => {
            mountPanel({ tickedIds: ['t2', 't4'] });
            const row = carry('t2');
            under = entry('e1');
            document.body.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 1, clientY: 1 }));
            library('end', row);
            await flushPromises();
            expect(ids()).toEqual([['t1', 't2', 't3'], ['t4']]);
            expect(assignMany.mock.calls).toEqual([[['t2', 't4'], 'e1']]);
            expect(wrapper.emitted('assigned')).toEqual([[{ ids: ['t2', 't4'], epicId: 'e1' }]]);
            expect(clear).not.toHaveBeenCalled();
        });

        it('changes nothing when it is let go off the epics, called off, or by a viewer', async () => {
            mountPanel();
            let row = carry('t2');
            moveOver(wrapper.find('.esp__title').element);
            library('end', row);
            expect(ids()).toEqual([['t1', 't2', 't3'], ['t4']]);

            row = carry('t2');
            moveOver(entry('e1'));
            document.body.dispatchEvent(new Event('touchcancel', { bubbles: true }));
            library('end', row);
            expect(ids()).toEqual([['t1', 't2', 't3'], ['t4']]);

            wrapper.unmount();
            perms.create = false;
            mountPanel();
            row = carry('t2');
            moveOver(entry('e1'));
            library('end', row);
            await flushPromises();
            expect(ids()).toEqual([['t1', 't2', 't3'], ['t4']]);
            expect(assignOne).not.toHaveBeenCalled();
        });

        it('leaves a card carried to another column there', async () => {
            mountPanel();
            const row = carry('t2');
            moveOver(entry('e1'));
            groups[1].prepend(row);
            moveOver(groups[1]);
            library('end', row);
            await flushPromises();
            expect(ids()).toEqual([['t1', 't3'], ['t2', 't4']]);
            expect(assignOne).not.toHaveBeenCalled();
        });
    });

    it('stays where it was put while it is over the view, and once the drag is over', async () => {
        mountPanel();
        const row = dragAcross('t2');
        groups[1].dispatchEvent(new Event('dragover', { bubbles: true }));
        expect(ids()).toEqual([['t1', 't3'], ['t2', 't4']]);
        row.dispatchEvent(new Event('dragend', { bubbles: true }));
        await wrapper.find('.esp__title').trigger('dragover');
        expect(ids()).toEqual([['t1', 't3'], ['t2', 't4']]);
    });
});
