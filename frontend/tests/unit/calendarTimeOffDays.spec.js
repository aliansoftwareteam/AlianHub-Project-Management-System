import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { ref } from 'vue';
import en from '@/locales/en';

const { leave } = vi.hoisted(() => ({ leave: { rows: [] } }));
vi.mock('@/services', async () => {
    const { apiRequest } = await import('../fakeTaskServer');
    return { apiRequest: (method, url, ...rest) => (String(url).includes('/pto?') ? Promise.resolve({ data: { status: true, data: leave.rows } }) : apiRequest(method, url, ...rest)) };
});
vi.mock('@/utils/TaskOperations', () => ({ default: {} }));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask: vi.fn() }));

import '@/services';
import Store from '@/store/index';
import CalendarViewComponent from '@/views/Projects/ProjectCalendarView/CalendarViewComponent.vue';
import { resetServer } from '../fakeTaskServer';
import { PROJECT, SPRINT, seedStore, threeLevels } from '../threeLevelTasks';

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
config.global.plugins = [i18n];

let wrapper;

beforeEach(() => {
    vi.stubEnv('TZ', 'America/New_York');
    resetServer(threeLevels());
    seedStore(Store);
    Store.state.projectData.mongoUpdatedTask = {};
});
afterEach(() => {
    wrapper?.unmount();
    vi.unstubAllEnvs();
});

it('the calendar marks a person away on the days they asked for, and on no other', async () => {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    leave.rows = [{ _id: 'l1', userId: 'u2', userName: 'Ada', startDate: `${month}-15T00:00:00.000Z`, endDate: `${month}-16T00:00:00.000Z` }];
    wrapper = mount(CalendarViewComponent, {
        props: { sprint: { id: SPRINT, _id: SPRINT, name: 'List' }, projectData: { ...PROJECT, sprintsObj: {} } },
        global: {
            plugins: [Store],
            mocks: { $t: (...args) => i18n.global.t(...args) },
            provide: { $companyId: ref('c1'), $userId: ref('u1'), $dateFormat: ref('DD/MM/YYYY'), searchedTask: ref(false), toggleTaskDetail: vi.fn() },
            stubs: { SpinnerComp: true, RouterLink: true },
        },
    });
    await flushPromises();
    await flushPromises();

    const marked = wrapper.findAll('[data-date]').filter((cell) => cell.find('.cv__pto').exists()).map((cell) => cell.attributes('data-date'));
    expect(marked).toEqual([`${month}-15`, `${month}-16`]);
});
