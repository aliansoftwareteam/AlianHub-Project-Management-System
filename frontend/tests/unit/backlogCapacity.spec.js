import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';

const { apiRequest, rights, features } = vi.hoisted(() => ({ apiRequest: vi.fn(), rights: { value: () => true }, features: { timeEstimateProjectApp: true } }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/molecules/Assignee/Assignee.vue', () => ({ default: { template: '<i />' } }));
vi.mock('@/utils/TaskOperations', () => ({ default: {} }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'settings/companyPriority': [], 'settings/companyUsers': [], 'settings/getSocketInstance': null, 'projectData/sprints': {}, 'settings/selectedCompany': { planFeature: features } }, state: {}, commit: vi.fn() }) }));
vi.mock('@/components/molecules/SprintScrum/SprintCapacityPanel.vue', () => ({ __esModule: true, default: { props: ['project', 'sprint'], emits: ['close'], template: '<button class="panel" @click="$emit(\'close\')">{{ sprint.name }} {{ project._id }}</button>' } }));
vi.mock('vue-toast-notification', () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));
vi.mock('vue-i18n', async (original) => ({ ...(await original()), useI18n: () => ({ t: (...args) => enText(...args) }) }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ checkPermission: (key) => rights.value(key) }),
    useGetterFunctions: () => ({ getUser: () => null, getTeam: () => null }),
}));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask: vi.fn() }));

import { enText } from '../helpers/enText';
import BacklogView from '@/views/Projects/BacklogView/BacklogView.vue';

const totals = (tasks, points) => ({ tasks, points, minutes: 0, done: 0, donePoints: 0, withoutPoints: 0 });
const section = (_id, name, state, extra = {}) => ({ _id, name, goal: '', state, startDate: null, endDate: null, isBacklog: false, private: false, folderId: '', totals: totals(0, 0), ...extra });
const STATUS = { key: 1, name: 'To Do', value: 'TODO', type: 'default_active' };

const CAPACITY = { scope: 'team', withoutEstimate: 0, team: { assignedMinutes: 75 * 60, availableMinutes: 64 * 60, overMinutes: 11 * 60, peopleOver: 1 }, people: [] };

let plan;
let wrapper;

const open = async () => {
    apiRequest.mockImplementation((method, url) => {
        const ok = (data) => Promise.resolve({ data: { status: true, data: structuredClone(data) } });
        if (url.includes('/sprints/capacity')) return ok(CAPACITY);
        return ok(url.includes('/planning/tasks') ? { items: [], total: 0, hasMore: false } : plan);
    });
    wrapper = mount(BacklogView, {
        props: { projectData: { _id: 'p1', CompanyId: 'c1', status: 'active', ProjectName: 'Shop', ProjectCode: 'P', taskTypeCounts: [{ key: 1, name: 'Task', value: 'task' }], taskStatusData: [STATUS] } },
        global: { mocks: { $t: enText }, provide: { $companyId: ref('c1'), $userId: ref('u1') }, stubs: { ShellIcon: true, TaskTypeIcon: true, AvatarImage: true, ListMenu: true, SprintSetupModal: true } },
    });
    await flushPromises();
};

beforeEach(() => {
    apiRequest.mockReset();
    localStorage.clear();
    rights.value = () => true;
    plan = {
        canListTasks: true, pace: 28, suggestedNext: { name: 'Sprint 9', startDate: new Date(2026, 11, 28), lengthDays: 14 },
        backlog: section('b1', 'Backlog', 'none', { isBacklog: true, totals: totals(1, 3) }), sources: [], sprints: [section('s1', 'Sprint 8', 'planned', { totals: totals(5, 34) })],
    };
    features.timeEstimateProjectApp = true;
});
afterEach(() => wrapper?.unmount());

describe('the capacity of a sprint', () => {
    const dated = { startDate: '2026-01-05T00:00:00.000Z', endDate: '2026-01-16T23:59:59.999Z' };
    const chip = () => wrapper.find('[data-section="s1"] [data-test="capacity-chip"]');
    const reads = () => apiRequest.mock.calls.filter(([, url]) => url.includes('/sprints/capacity')).length;

    it('is on its card as in the header of the sprint, and opens the same panel', async () => {
        Object.assign(plan.sprints[0], dated);
        await open();
        expect(chip().text()).toMatch(/75h of 64h\s*11h over/);
        await chip().trigger('click');
        await vi.waitFor(() => expect(wrapper.find('.panel').text()).toBe('Sprint 8 p1'));
        await wrapper.find('.panel').trigger('click');
        expect(wrapper.find('.panel').exists()).toBe(false);
    });

    it('is not read again when only the screen changes', async () => {
        Object.assign(plan.sprints[0], dated);
        await open();
        const before = reads();
        await wrapper.find('[data-section="s1"] .bv__fold').trigger('click');
        await new Promise((resolve) => { setTimeout(resolve, 700); });
        expect([before, reads()]).toEqual([1, 1]);
    });

    it('asks a lead for the dates it needs, and nobody else', async () => {
        await open();
        expect(wrapper.find('[data-test="capacity-set-dates"]').exists()).toBe(true);
        await wrapper.find('[data-test="capacity-set-dates"]').trigger('click');
        expect(wrapper.html()).toContain('sprint-setup-modal');
        wrapper.unmount();
        rights.value = () => false;
        await open();
        expect(wrapper.find('[data-test="capacity-set-dates"]').exists()).toBe(false);
        expect(reads()).toBe(0);
    });

    it('is left out for a company without time estimates', async () => {
        Object.assign(plan.sprints[0], dated);
        features.timeEstimateProjectApp = false;
        await open();
        expect([chip().exists(), reads()]).toEqual([false, 0]);
    });
});
