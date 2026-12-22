import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { readFileSync } from 'fs';
import path from 'path';

const { getters, stub } = vi.hoisted(() => ({
    getters: {
        'settings/selectedCompany': { _id: 'company-1' },
        'settings/companyUserDetail': { roleType: 1 },
    },
    stub: (name) => ({ default: { name, render: () => null } }),
}));

vi.mock('vuex', () => ({ useStore: () => ({ getters }) }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ addZero: (n) => String(n).padStart(2, '0') }),
    useGetterFunctions: () => ({ getUser: (id) => ({ id, Employee_Name: 'Ana' }) }),
    useMoment: () => ({ changeDateFormate: (value) => new Date(value).toDateString() }),
}));
vi.mock('@/components/atom/UserProfile/UserProfile', () => stub('UserProfile'));
vi.mock('vue3-timepicker', () => ({ default: { name: 'VueTimepicker', emits: ['change'], render: () => null } }));

import EstimateHourTable from '@/components/molecules/EstimateHourTable/EstimateHourTable.vue';

const SATURDAY = 5;
const OCTOBER_LAST_WEEK = ['26', '27', '28', '29', '30', '31', '01'];

const open = async (dueDate) => {
    const wrapper = mount(EstimateHourTable, {
        props: { projectId: 'project-1', sprintId: 'sprint-1', taskId: 'task-1', dueDate, createdAt: new Date(2026, 0, 1), AssigneeUserId: ['user-1'] },
        global: { stubs: { VDatePicker: { name: 'VDatePicker', props: ['attributes', 'modelValue', 'modelConfig', 'maxDate', 'popover'], render: () => null } } },
    });
    await flushPromises();
    return wrapper;
};

const shownDays = (wrapper) => wrapper.findAll('.estimate__daysdate-tr th b').map((node) => node.text());
const shownRange = (wrapper) => wrapper.findComponent({ name: 'VDatePicker' }).props('attributes')[0].dates;
const cell = (wrapper, index) => wrapper.findAll('tbody td.est_esditing_block')[index];

describe('EstimateHourTable plans a task due on a Saturday', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 9, 28, 10));
    });
    afterEach(() => { vi.useRealTimers(); });

    it('saves hours typed on Saturday 31 October', async () => {
        const wrapper = await open(new Date(2026, 9, 31, 10));
        expect(shownDays(wrapper)).toEqual(OCTOBER_LAST_WEEK);

        await cell(wrapper, SATURDAY).find('span').trigger('click');
        wrapper.findComponent({ name: 'VueTimepicker' }).vm.$emit('change', { data: { H: '4', m: '30' } });
        const [rows] = wrapper.emitted('update:updatedETA').at(-1);
        expect(rows).toMatchObject([{ UserId: 'user-1', minutes: 270, timeStamp: new Date(2026, 9, 31).getTime() }]);
    });

    it('keeps the due day open when the due date is stored at midnight, and the day after closed', async () => {
        const wrapper = await open(new Date(2026, 9, 31));
        await cell(wrapper, SATURDAY + 1).find('span').trigger('click');
        expect(wrapper.findComponent({ name: 'VueTimepicker' }).exists()).toBe(false);
        await cell(wrapper, SATURDAY).find('span').trigger('click');
        expect(wrapper.findComponent({ name: 'VueTimepicker' }).exists()).toBe(true);
    });

    it('shows the Monday to Sunday week of a changed due date, under the same range', async () => {
        const wrapper = await open(new Date(2026, 9, 14, 10));
        await wrapper.setProps({ dueDate: new Date(2026, 9, 31, 10) });
        expect(shownDays(wrapper)).toEqual(OCTOBER_LAST_WEEK);
        expect(shownRange(wrapper).start.toDateString()).toBe(new Date(2026, 9, 26).toDateString());
        expect(shownRange(wrapper).end.toDateString()).toBe(new Date(2026, 10, 1).toDateString());
    });

    it('stays on the week being planned when the same due date arrives in another form', async () => {
        const due = new Date(2026, 10, 20, 10);
        const wrapper = await open(due);
        await wrapper.setProps({ dueDate: due.toISOString() });
        expect(shownDays(wrapper)).toEqual(OCTOBER_LAST_WEEK);
    });
});

describe('EstimateHourTable fits all seven days', () => {
    const css = readFileSync(path.resolve(__dirname, '../../src/components/molecules/EstimateHourTable/style.css'), 'utf8');

    it('needs no more than the planning sidebar offers', () => {
        const sidebar = readFileSync(path.resolve(__dirname, '../../src/components/molecules/EstimateHours/EstimateHours.vue'), 'utf8');
        const panel = Number(sidebar.match(/width="(\d+)px"/)[1]) - 2 * 15;
        const table = css.match(/table\.table\.table-astimated-hour \{[^}]*\}/)[0];
        expect(table).toContain('table-layout: fixed');
        expect(Number(table.match(/min-width: (\d+)px/)[1])).toBeLessThanOrEqual(panel);
    });

    it('does not hide the scrollbar a narrow screen needs', () => {
        expect(css).not.toMatch(/::-webkit-scrollbar\s*\{\s*display:\s*none/);
    });
});
