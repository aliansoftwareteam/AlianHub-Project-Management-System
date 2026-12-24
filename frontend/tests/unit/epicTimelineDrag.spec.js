import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import EpicTimeline from '@/views/Projects/EpicsView/EpicTimeline.vue';

const DAY_PX = 10;
const EPIC = { _id: 'e1', name: 'Checkout', startDate: '2026-12-10T00:00:00.000Z', dueDate: '2026-12-14T00:00:00.000Z', taskCount: 4, completedCount: 1 };

const open = (props = {}) => {
    const wrapper = mount(EpicTimeline, {
        props: { epics: [EPIC, { _id: 'e2', name: 'Undated' }], canEdit: true, ...props },
        attachTo: document.body,
    });
    Object.defineProperty(wrapper.find('.et__guides').element, 'clientWidth', { value: 31 * DAY_PX });
    return wrapper;
};
const pointer = (target, type, x, extra = {}) => {
    const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, ...extra });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    target.element.dispatchEvent(event);
};
const drag = async (target, bar, days) => {
    pointer(target, 'pointerdown', 100);
    pointer(bar, 'pointermove', 100 + days * DAY_PX);
    await nextTick();
    pointer(bar, 'pointerup', 100 + days * DAY_PX);
};
const saved = (wrapper) => (wrapper.emitted('dates') || []).map(([epic, dates]) => [epic._id, dates.startDate, dates.dueDate]);

describe('changing dates on the epics timeline', () => {
    let wrapper;
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-18T10:00:00.000Z'));
    });
    afterEach(() => {
        wrapper.unmount();
        vi.useRealTimers();
    });

    it('moves both dates with the bar and one date with an end', async () => {
        wrapper = open();
        const bar = wrapper.find('.et__bar');
        await drag(bar, bar, 3);
        await drag(wrapper.find('[data-edge="start"]'), bar, -2);
        await drag(wrapper.find('[data-edge="end"]'), bar, 5);
        expect(saved(wrapper)).toEqual([
            ['e1', '2026-12-13', '2026-12-17'],
            ['e1', '2026-12-08', '2026-12-14'],
            ['e1', '2026-12-10', '2026-12-19'],
        ]);
    });

    it('saves nothing for a click, a drag back to its place, Escape or a cancelled touch', async () => {
        wrapper = open();
        const bar = wrapper.find('.et__bar');
        await drag(bar, bar, 0);
        pointer(bar, 'pointerdown', 100);
        pointer(bar, 'pointermove', 150);
        pointer(bar, 'pointermove', 100);
        pointer(bar, 'pointerup', 100);
        pointer(bar, 'pointerdown', 100);
        pointer(bar, 'pointermove', 150);
        await bar.trigger('keydown', { key: 'Escape' });
        pointer(bar, 'pointerup', 150);
        pointer(bar, 'pointerdown', 100);
        pointer(bar, 'pointermove', 150);
        pointer(bar, 'pointercancel', 150);
        expect(saved(wrapper)).toEqual([]);
    });

    it('collects arrow keys into one save, and Shift changes the due date', async () => {
        wrapper = open();
        const bar = wrapper.find('.et__bar');
        await bar.trigger('keydown', { key: 'ArrowRight' });
        await bar.trigger('keydown', { key: 'ArrowRight' });
        await bar.trigger('keydown', { key: 'ArrowRight', shiftKey: true });
        expect(saved(wrapper)).toEqual([]);
        vi.advanceTimersByTime(1000);
        expect(saved(wrapper)).toEqual([['e1', '2026-12-12', '2026-12-17']]);
    });

    it('ignores a bar whose last change is still being saved', async () => {
        wrapper = open({ savingIds: ['e1'] });
        const bar = wrapper.find('.et__bar');
        await drag(bar, bar, 3);
        await bar.trigger('keydown', { key: 'ArrowRight' });
        vi.advanceTimersByTime(1000);
        expect(saved(wrapper)).toEqual([]);
    });

    it('is read-only for a viewer, with undated epics still listed beside', async () => {
        wrapper = open({ canEdit: false });
        const bar = wrapper.find('.et__bar');
        await drag(bar, bar, 3);
        await bar.trigger('keydown', { key: 'ArrowRight' });
        vi.advanceTimersByTime(1000);
        expect(saved(wrapper)).toEqual([]);
        expect(bar.attributes('role')).toBeUndefined();
        expect(wrapper.find('[data-edge]').exists()).toBe(false);
        expect(wrapper.find('.et__tray').text()).toContain('Undated');
    });

    it('keeps unsaved arrow steps when the same bar is then dragged', async () => {
        wrapper = open();
        const bar = wrapper.find('.et__bar');
        await bar.trigger('keydown', { key: 'ArrowRight' });
        await drag(bar, bar, 3);
        vi.advanceTimersByTime(1000);
        expect(saved(wrapper)).toEqual([['e1', '2026-12-14', '2026-12-18']]);
    });

    it('saves unsaved arrow steps when the timeline is left, and drops a half-made drag', async () => {
        wrapper = open();
        await wrapper.find('.et__bar').trigger('keydown', { key: 'ArrowRight' });
        wrapper.unmount();
        expect(saved(wrapper)).toEqual([['e1', '2026-12-11', '2026-12-15']]);

        wrapper = open();
        const bar = wrapper.find('.et__bar');
        pointer(bar, 'pointerdown', 100);
        pointer(bar, 'pointermove', 150);
        wrapper.unmount();
        expect(saved(wrapper)).toEqual([]);
        wrapper = open();
    });

    it('counts a scroll made with the button held, even when the pointer does not move after it', async () => {
        wrapper = open();
        const bar = wrapper.find('.et__bar');
        pointer(bar, 'pointerdown', 100);
        pointer(bar, 'pointermove', 120);
        wrapper.find('.et__main').element.scrollLeft += 50;
        pointer(bar, 'pointerup', 120);
        expect(saved(wrapper)).toEqual([['e1', '2026-12-17', '2026-12-21']]);
    });

    it('draws today on the calendar day of the person, not of UTC', () => {
        // 01:00 on 18 December in India is still the 17th in UTC.
        vi.setSystemTime(new Date('2026-12-17T19:30:00.000Z'));
        const zone = vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-330);
        wrapper = open();
        zone.mockRestore();
        expect(parseFloat(wrapper.find('.et__today').element.style.left)).toBeCloseTo((17 / 31) * 100, 3);
    });
});
