import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import EpicTimeline from '@/views/Projects/EpicsView/EpicTimeline.vue';

const epic = (id, sortIndex, extra = {}) => ({ _id: id, name: `Epic ${id}`, sortIndex, startDate: '2026-12-10T00:00:00.000Z', dueDate: '2026-12-14T00:00:00.000Z', ...extra });
const EPICS = [epic('a', 1000), epic('b', 2000), epic('c', 3000)];

const pointer = (target, type, x) => {
    const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    target.element.dispatchEvent(event);
};

let wrapper;
const open = (props = {}) => {
    wrapper = mount(EpicTimeline, { props: { epics: EPICS, canEdit: true, canCreate: true, ...props }, attachTo: document.body, global: { stubs: { ShellIcon: true } } });
    const guides = wrapper.find('.et__guides');
    if (guides.exists()) Object.defineProperty(guides.element, 'clientWidth', { value: 310 });
    return wrapper;
};
const created = () => (wrapper.emitted('create') || []).map(([fields]) => fields);
const type = async (selector, name, key = 'Enter') => {
    const input = wrapper.find(selector);
    await input.setValue(name);
    await input.trigger('keydown', { key });
};

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-18T10:00:00.000Z'));
});
afterEach(() => {
    wrapper?.unmount();
    vi.useRealTimers();
});

describe('creating epics on the timeline', () => {
    it('turns "+ New epic" into an input that makes two-week epics and stays open until Escape', async () => {
        open();
        await wrapper.find('[data-new-epic]').trigger('click');
        await type('[data-add="top"]', 'Checkout');
        await type('[data-add="top"]', 'Search');
        expect(created()).toEqual([
            { name: 'Checkout', startDate: '2026-12-18', dueDate: '2026-12-31' },
            { name: 'Search', startDate: '2026-12-18', dueDate: '2026-12-31' },
        ]);
        await wrapper.find('[data-add="top"]').trigger('keydown', { key: 'Escape' });
        expect(wrapper.find('[data-add="top"]').exists()).toBe(false);
    });

    it('asks for the first epic, focused, on an empty timeline', async () => {
        open({ epics: [] });
        await nextTick();
        await nextTick();
        const input = wrapper.find('[data-add="top"]');
        expect(input.attributes('placeholder')).toBe('Epics.timeline_first_epic');
        expect(document.activeElement).toBe(input.element);
        expect(wrapper.find('.et__empty').exists()).toBe(false);
    });

    it('offers no create row to someone who may not create', () => {
        open({ canCreate: false, canEdit: false });
        expect(wrapper.find('[data-new-epic]').exists()).toBe(false);
        expect(wrapper.find('[data-add-task]').exists()).toBe(false);
    });

    it('puts an epic between two rows in manual order, and offers no "+" otherwise', async () => {
        open({ canInsert: true });
        expect(wrapper.findAll('[data-gap]').map((gap) => gap.attributes('data-gap'))).toEqual(['1', '2']);
        await wrapper.find('[data-gap="2"]').trigger('click');
        await type('[data-add="gap"]', 'Between');
        expect(wrapper.emitted('create')).toEqual([[{ name: 'Between', startDate: '2026-12-18', dueDate: '2026-12-31' }, EPICS[2]]]);
        expect(wrapper.find('[data-add="gap"]').exists()).toBe(false);
        await wrapper.setProps({ canInsert: false });
        expect(wrapper.find('[data-gap]').exists()).toBe(false);
    });
});

describe('opening an epic and adding a task from the timeline', () => {
    it('opens the epic on a click of its bar or name, and on Enter on the bar', async () => {
        open();
        const bar = wrapper.find('[data-bar="b"]');
        pointer(bar, 'pointerdown', 100);
        pointer(bar, 'pointerup', 100);
        await wrapper.find('[data-open="c"]').trigger('click');
        await wrapper.find('[data-bar="a"]').trigger('keydown', { key: 'Enter' });
        expect(wrapper.emitted('open').map(([row]) => row._id)).toEqual(['b', 'c', 'a']);
    });

    it('does not open the epic when the bar was dragged', async () => {
        open();
        const bar = wrapper.find('[data-bar="b"]');
        pointer(bar, 'pointerdown', 100);
        pointer(bar, 'pointermove', 130);
        await nextTick();
        pointer(bar, 'pointerup', 130);
        expect(wrapper.emitted('open')).toBeUndefined();
        expect(wrapper.emitted('dates')).toHaveLength(1);
    });

    it('lets a viewer open an epic from its bar', async () => {
        open({ canEdit: false, canCreate: false });
        await wrapper.find('[data-bar="a"]').trigger('click');
        expect(wrapper.emitted('open').map(([row]) => row._id)).toEqual(['a']);
    });

    it('asks for a task in the epic of the row', async () => {
        open();
        await wrapper.find('[data-add-task="b"]').trigger('click');
        expect(wrapper.emitted('addTask').map(([row]) => row._id)).toEqual(['b']);
    });
});
