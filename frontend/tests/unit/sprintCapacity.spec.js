import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount, shallowMount } from '@vue/test-utils';
import { nextTick, reactive } from 'vue';
import { createStore } from 'vuex';

const { apiRequest, openTask, toast } = vi.hoisted(() => ({
    apiRequest: vi.fn(),
    openTask: vi.fn(),
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }
}));

vi.mock('@/store/index', () => ({ default: { getters: {} } }));
vi.mock('@/services', () => ({ apiRequest, apiRequestWithoutCompnay: vi.fn() }));
vi.mock('@/locales/main', () => ({ i18n: { global: { t: (key) => key } } }));
vi.mock('@/utils/storageQueryBuild', () => ({ storageQueryBuilder: vi.fn() }));
vi.mock('@/composable/commonFunction', () => ({ isBundledPriorityImage: vi.fn(), getTimeRange: vi.fn() }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ checkPermission: () => true }),
    useGetterFunctions: () => ({ getUser: (id) => ({ Employee_Name: { omar: 'Omar', zoe: 'Zoe', neha: 'Neha' }[id] || '' }), getTeam: (id) => (id === '1' ? { assigneeUsersArray: ['zoe'] } : null) })
}));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask }));
vi.mock('@/components/atom/UserProfile/UserProfile.vue', () => ({ default: { template: '<i />' } }));
vi.mock('vue-toast-notification', () => ({ useToast: () => toast }));

import en from '@/locales/en';
import ListMenu from '@/components/molecules/ListMenu/ListMenu.vue';
import SprintCapacityChip from '@/components/molecules/SprintScrum/SprintCapacityChip.vue';
import { startedWithLabel } from '@/views/Projects/composables/sprintCapacity';
import ProjectHeader from '@/views/Projects/components/ProjectHeader.vue';
import SprintCapacityPanel from '@/components/molecules/SprintScrum/SprintCapacityPanel.vue';

const i18n = config.global.plugins[0];
i18n.global.setLocaleMessage('en', en);

const HOUR = 60;
const DATES = { startDate: '2026-01-05T00:00:00Z', endDate: '2026-01-16T23:59:59Z' };
const SPRINT = { _id: 's1', id: 's1', name: 'Sprint 8', projectId: 'p1', isScrum: true, state: 'planned', folderId: 'f1', ...DATES };
const PROJECT = { _id: 'p1', ProjectName: 'Launch', isGlobalPermission: true };

const row = (name, available, assigned, extra = {}) => ({
    userId: name.toLowerCase(), name, avatar: '', hoursPerDay: 8, ownHoursPerDay: 8, workingDays: 10, unavailableDays: 0, unavailableMinutes: 0, isTimeOff: false, isAdded: false, hasOwnHours: true, hasLeft: false,
    availableMinutes: available * HOUR, assignedMinutes: assigned * HOUR, overMinutes: Math.max(0, assigned - available) * HOUR,
    status: assigned > available ? 'over' : assigned >= available * 0.8 ? 'full' : 'free', tasks: [], ...extra
});
const RAVI = row('Ravi', 64, 75, { unavailableDays: 2, tasks: [{ _id: 't1', TaskKey: 'L-1', TaskName: 'Checkout', minutes: 75 * HOUR, done: true }] });
const NEHA = row('Neha', 80, 64);
const capacityOf = (people, over = {}) => ({
    sprintId: 's1', ...DATES, reason: '', scope: 'team', canEdit: true, workingDays: 10, unassignedMinutes: 0, withoutEstimate: 3, people,
    team: {
        availableMinutes: people.reduce((sum, p) => sum + p.availableMinutes, 0),
        assignedMinutes: people.reduce((sum, p) => sum + p.assignedMinutes, 0),
        overMinutes: 0, peopleOver: people.filter((p) => p.overMinutes).length, status: 'full'
    },
    ...over
});
const TEAM = capacityOf([RAVI, NEHA]);

let capacityAnswer;
beforeEach(() => {
    capacityAnswer = async () => TEAM;
    apiRequest.mockImplementation(async (method, url) => {
        if (method === 'get' && url.startsWith('/api/v2/sprints/capacity?')) return { data: { status: true, data: await capacityAnswer() } };
        if (url === '/api/v2/sprints/start') return { data: { status: true, data: { ...SPRINT, state: 'active' } } };
        throw new Error(`unexpected ${method} ${url}`);
    });
});
const mounted = [];
afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.clearAllMocks();
});

const show = (component, props, plugins = []) => {
    const wrapper = mount(component, { props, attachTo: document.body, global: { plugins, mocks: { $t: i18n.global.t } } });
    mounted.push(wrapper);
    return wrapper;
};
/* The figures sit in elements of their own, so their texts are joined as they are read, not as textContent glues them. */
const text = (node) => {
    if (!node) return '';
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const parts = [];
    while (walker.nextNode()) parts.push(walker.currentNode.data.trim());
    return parts.filter(Boolean).join(' ');
};
const inBody = (selector) => document.body.querySelector(selector);
const allInBody = (selector) => [...document.body.querySelectorAll(selector)];
const reads = () => apiRequest.mock.calls.filter(([method]) => method === 'get');
const starts = () => apiRequest.mock.calls.filter(([, url]) => url === '/api/v2/sprints/start');

describe('the summary in the sprint header', () => {
    const chip = async (props = {}) => {
        const wrapper = show(SprintCapacityChip, { sprint: SPRINT, ...props });
        await flushPromises();
        return wrapper;
    };

    it('reads one person over when the team as a whole fits, in the warning colour', async () => {
        const button = (await chip()).get('[data-test="capacity-chip"]');
        expect(text(button.element)).toBe('139h of 144h 1 person over');
        expect(button.classes()).toContain('is-over');
        expect(button.attributes('title')).toBe('3 tasks without an estimate');
    });

    it('gives the hours when the team is over, and says what is free when all fits', async () => {
        capacityAnswer = async () => capacityOf([RAVI], { team: { availableMinutes: 64 * HOUR, assignedMinutes: 75 * HOUR, overMinutes: 11 * HOUR, peopleOver: 1, status: 'over' } });
        expect(text((await chip()).element)).toBe('75h of 64h 11h over');
        capacityAnswer = async () => capacityOf([NEHA]);
        const calm = await chip();
        expect(text(calm.element)).toBe('64h of 80h 16h free');
        expect(calm.classes()).not.toContain('is-over');
    });

    it('shows a member their own hours, and nothing when they have none', async () => {
        capacityAnswer = async () => capacityOf([RAVI], { scope: 'self', team: null, withoutEstimate: null });
        expect(text((await chip()).element)).toBe('You 75h of 64h 11h over');
        capacityAnswer = async () => capacityOf([], { scope: 'self', team: null, withoutEstimate: null });
        expect((await chip()).find('button').exists()).toBe(false);
    });

    it('offers dates to those who may set them, and reads nothing without them', async () => {
        const undated = { ...SPRINT, startDate: null, endDate: null };
        const lead = await chip({ sprint: undated, canSetDates: true });
        expect(text(lead.element)).toBe('Set dates to see capacity');
        await lead.trigger('click');
        expect(lead.emitted('set-dates')).toHaveLength(1);
        expect((await chip({ sprint: undated })).find('button').exists()).toBe(false);
        expect(reads()).toHaveLength(0);
    });

    it('is read again once, a moment after the tasks or the dates change', async () => {
        vi.useFakeTimers();
        const tasks = reactive([{ _id: 't1', totalEstimatedTime: 60 }]);
        const wrapper = await chip({ tasks });
        expect(reads()).toHaveLength(1);
        tasks[0].totalEstimatedTime = 120;
        await nextTick();
        tasks.push({ _id: 't2' });
        await nextTick();
        expect(reads()).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(600);
        expect(reads()).toHaveLength(2);
        await wrapper.setProps({ sprint: { ...SPRINT, endDate: '2026-01-20T23:59:59Z' } });
        await vi.advanceTimersByTimeAsync(600);
        expect(reads()).toHaveLength(3);
    });

    it('keeps its figures when a later read fails', async () => {
        vi.useFakeTimers();
        const wrapper = await chip();
        capacityAnswer = async () => { throw new Error('down'); };
        await wrapper.setProps({ tasks: [{ _id: 't1' }] });
        await vi.advanceTimersByTimeAsync(600);
        expect(text(wrapper.element)).toContain('139h of 144h');
    });
});

describe('the panel', () => {
    const seat = (userId, extra = {}) => ({ userId, status: 2, isDelete: false, roleType: 3, ...extra });
    const store = createStore({
        getters: { 'settings/companyUsers': () => [seat('neha'), seat('omar'), seat('zoe'), seat('gone', { isDelete: true })] },
        mutations: { 'projectData/mutateSprints': () => {} }
    });
    const panel = async (project = PROJECT) => {
        const wrapper = show(SprintCapacityPanel, { project, sprint: SPRINT }, [store]);
        await flushPromises();
        return wrapper;
    };

    it('gives the team, each person in the order they came, and what is left over', async () => {
        await panel();
        expect(inBody('[role="dialog"]').getAttribute('aria-label')).toBe('Sprint 8 · capacity');
        expect(text(inBody('[data-test="capacity-team"]'))).toBe('Team 139h of 144h 1 person over');
        const people = allInBody('[data-test="capacity-person"]').map(text);
        expect(people[0]).toBe('Ravi 75h of 64h 11h over 2 days unavailable · 8h a day');
        expect(people[1]).toBe('Neha 64h of 80h Full · 16h free 8h a day');
        expect(text(inBody('[data-test="capacity-rest"]'))).toBe('Not assigned 0h 3 tasks without an estimate');
    });

    it('opens a person to their tasks, and a task closes the panel and opens', async () => {
        const wrapper = await panel();
        const toggle = inBody('[data-test="capacity-person"] button');
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        toggle.click();
        await nextTick();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        expect(text(inBody('[data-test="capacity-task"]'))).toBe('L-1 Checkout Completed 75h');
        inBody('[data-test="capacity-task"]').click();
        expect(wrapper.emitted('close')).toHaveLength(1);
        expect(openTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1', sprintId: 's1', folderId: 'f1', taskId: 't1' }));
    });

    it('follows the sprint while it is open, and keeps hours being typed', async () => {
        vi.useFakeTimers();
        const wrapper = await panel();
        inBody('[data-test="capacity-person"] button').click();
        await nextTick();
        const field = inBody('[data-test="capacity-hours"]');
        field.value = '3';
        field.dispatchEvent(new Event('input'));
        capacityAnswer = async () => capacityOf([{ ...RAVI, assignedMinutes: 20 * HOUR, overMinutes: 0, status: 'free' }]);
        await wrapper.setProps({ sprint: { ...SPRINT, updatedAt: '2026-01-06T00:00:00Z' } });
        await vi.advanceTimersByTimeAsync(600);
        expect(text(inBody('[data-test="capacity-team"]'))).toContain('20h of 64h');
        expect(field.value).toBe('3');
    });

    it('closes with Escape', async () => {
        const wrapper = await panel();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(wrapper.emitted('close')).toHaveLength(1);
    });

    it('says so when nobody has work, and when it cannot be read, with a way to try again', async () => {
        capacityAnswer = async () => { throw new Error('down'); };
        await panel();
        expect(text(inBody('.scp__failed'))).toContain('The capacity could not be read.');
        capacityAnswer = async () => capacityOf([]);
        inBody('.scp__failed button').click();
        await flushPromises();
        expect(text(inBody('.scp__none'))).toBe('No one has work in this sprint yet');
    });
});

describe('the team and hours in the panel', () => {
    const OMAR = row('Omar', 40, 0, { isAdded: true, hasOwnHours: false, hoursPerDay: 4 });
    const store = createStore({
        getters: { 'settings/companyUsers': () => ['neha', 'omar', 'zoe'].map((userId) => ({ userId, status: 2, isDelete: false, roleType: 3 })) },
        mutations: { 'projectData/mutateSprints': () => {} }
    });
    const sent = () => apiRequest.mock.calls.filter(([method]) => method === 'put').map(([, url, body]) => [url, body]);
    const open = async (capacity, at = 0, project = PROJECT) => {
        capacityAnswer = async () => capacity;
        show(SprintCapacityPanel, { project, sprint: SPRINT }, [store]);
        await flushPromises();
        if (capacity.people.length) allInBody('.scp__toggle')[at].click();
        await nextTick();
    };
    const set = async (selector, value) => {
        const field = inBody(selector);
        field.value = value;
        field.dispatchEvent(new Event('change'));
        await flushPromises();
    };
    beforeEach(() => {
        const answer = apiRequest.getMockImplementation();
        apiRequest.mockImplementation(async (...args) => (args[0] === 'put' ? { data: { status: true, data: { ...SPRINT } } } : answer(...args)));
    });

    it('sets a person\'s hours beside the ones set before, and reads the figures again', async () => {
        await open(capacityOf([RAVI, OMAR]));
        await set('[data-test="capacity-hours"]', '4.5');
        expect(sent()).toEqual([['/api/v2/sprints/capacity', { sprintId: 's1', people: [{ userId: 'omar', hoursPerDay: 4 }, { userId: 'ravi', hoursPerDay: 4.5 }] }]]);
        expect(reads()).toHaveLength(3);
    });

    it('keeps the people another lead added while the panel was open', async () => {
        await open(capacityOf([RAVI]));
        capacityAnswer = async () => capacityOf([RAVI, OMAR]);
        await set('[data-test="capacity-hours"]', '5');
        expect(sent()[0][1].people).toEqual([{ userId: 'omar', hoursPerDay: 4 }, { userId: 'ravi', hoursPerDay: 5 }]);
    });

    it('sends nothing when the team cannot be read first, and says so', async () => {
        await open(capacityOf([RAVI]));
        capacityAnswer = async () => { throw new Error('down'); };
        await set('[data-test="capacity-hours"]', '5');
        expect(sent()).toEqual([]);
        expect(text(inBody('[role="alert"]'))).not.toBe('');
        expect(inBody('[data-test="capacity-team"]')).not.toBeNull();
    });

    it('keeps the keyboard focus in the dialog after a save', async () => {
        await open(capacityOf([RAVI]));
        const field = inBody('[data-test="capacity-hours"]');
        field.focus();
        field.value = '5';
        field.dispatchEvent(new Event('change'));
        await nextTick();
        field.blur();
        await flushPromises();
        expect(document.activeElement).toBe(field);
    });

    it('offers no hours for someone who has left', async () => {
        await open(capacityOf([{ ...RAVI, hasLeft: true }]));
        expect(allInBody('[data-test="capacity-task"]')).toHaveLength(1);
        expect(inBody('[data-test="capacity-hours"]')).toBeNull();
    });

    it('refuses hours a day cannot have, and sends nothing', async () => {
        await open(capacityOf([RAVI]));
        await set('[data-test="capacity-hours"]', '25');
        expect(sent()).toEqual([]);
        expect(text(inBody('[role="alert"]'))).toContain('from 0 to 24');
        expect(inBody('[data-test="capacity-hours"]').value).toBe('');
    });

    it('an emptied field gives a person with work their own hours back', async () => {
        await open(capacityOf([{ ...RAVI, isAdded: true, hasOwnHours: false, hoursPerDay: 4 }]));
        await set('[data-test="capacity-hours"]', '');
        expect(sent()[0][1].people).toEqual([]);
    });

    it('offers those who can open the project and are not listed, and adds the one picked', async () => {
        await open(capacityOf([NEHA]));
        expect([...inBody('[data-test="capacity-add"]').options].map((option) => option.value)).toEqual(['', 'omar', 'zoe']);
        await set('[data-test="capacity-add"]', 'zoe');
        expect(sent()[0][1].people).toEqual([{ userId: 'zoe', hoursPerDay: null }]);
    });

    it('on a private project offers its people and their teams alone', async () => {
        await open(capacityOf([NEHA]), 0, { ...PROJECT, isPrivateSpace: true, AssigneeUserId: ['neha', 'tId_1'] });
        expect([...inBody('[data-test="capacity-add"]').options].map((option) => option.value)).toEqual(['', 'zoe']);
    });

    it('removes someone added who has no work, and offers no removal for someone who has', async () => {
        await open(capacityOf([OMAR]));
        inBody('[data-test="capacity-remove"]').click();
        await flushPromises();
        expect(sent()[0][1].people).toEqual([]);
        document.body.innerHTML = '';
        await open(capacityOf([{ ...RAVI, isAdded: true }]));
        expect(inBody('[data-test="capacity-remove"]')).toBeNull();
    });

    it('changes nothing for a reader who may not edit', async () => {
        await open(capacityOf([RAVI], { canEdit: false }));
        expect(inBody('[data-test="capacity-hours"]')).toBeNull();
        expect(inBody('[data-test="capacity-add"]')).toBeNull();
    });

    it('says why the server refused', async () => {
        await open(capacityOf([RAVI]));
        const answer = apiRequest.getMockImplementation();
        apiRequest.mockImplementation(async (...args) => (args[0] === 'put' ? { data: { status: false, statusText: 'A completed sprint cannot be edited.' } } : answer(...args)));
        await set('[data-test="capacity-hours"]', '4');
        expect(text(inBody('[role="alert"]'))).toBe('A completed sprint cannot be edited.');
    });
});

describe('what the sprint report says of it', () => {
    it('gives the figures kept at the start, and nothing for a sprint that kept none', () => {
        const t = i18n.global.t;
        expect(startedWithLabel(t, { availableMinutes: 64 * HOUR, assignedMinutes: 75 * HOUR, peopleOver: 1 })).toBe('Planned 75h of 64h available when it started, with 1 person over');
        expect(startedWithLabel(t, { availableMinutes: 80 * HOUR, assignedMinutes: 75 * HOUR, peopleOver: 0 })).toBe('Planned 75h of 80h available when it started');
        expect(startedWithLabel(t, null)).toBe('');
    });
});

describe('starting a sprint', () => {
    const makeStore = (timeEstimateProjectApp = true) => createStore({
        getters: {
            'projectData/sprints': () => ({ p1: [SPRINT] }),
            'projectData/folders': () => ({ p1: [] }),
            'settings/selectedCompany': () => ({ planFeature: { timeEstimateProjectApp } })
        },
        mutations: { 'projectData/mutateSprints': () => {} }
    });
    const start = async ({ planned = true } = {}) => {
        const wrapper = show(ListMenu, { headless: true, project: PROJECT, sprint: SPRINT }, [makeStore(planned)]);
        wrapper.vm.run('start-sprint');
        await flushPromises();
        return wrapper;
    };
    const act = async (action) => {
        inBody(`[data-action="${action}"]`).click();
        await flushPromises();
    };
    const warning = () => inBody('[role="alertdialog"]');

    it('warns, names who has too much, and starts only when told to', async () => {
        await start();
        await vi.waitFor(() => expect(warning()).not.toBeNull());
        expect(text(warning())).toContain('Ravi has 11h too much.');
        expect(text(warning())).not.toContain('Neha');
        expect(starts()).toHaveLength(0);
        await act('start-anyway');
        expect(starts()).toHaveLength(1);
        expect(reads()).toHaveLength(1);
        expect(warning()).toBeNull();
        expect(toast.success).toHaveBeenCalledWith('Sprint started', { position: 'top-right' });
    });

    it('names five at most, the most overloaded first', async () => {
        capacityAnswer = async () => capacityOf([1, 2, 3, 4, 5, 6, 7].map((n) => row(`P${n}`, 10, 10 + n)));
        await start();
        await vi.waitFor(() => expect(warning()).not.toBeNull());
        const named = allInBody('[data-test="start-over-person"]').map(text);
        expect(named).toHaveLength(5);
        expect(named[0]).toBe('P7 has 7h too much.');
        expect(text(warning())).toContain('2 more people have too much.');
    });

    it('opens the panel from the warning, and starts nothing', async () => {
        await start();
        await vi.waitFor(() => expect(warning()).not.toBeNull());
        await act('review');
        await vi.waitFor(() => expect(inBody('[data-test="capacity-team"]')).not.toBeNull());
        expect(starts()).toHaveLength(0);
    });

    it.each([
        ['everyone fits', async () => capacityOf([NEHA])],
        ['the check fails', async () => { throw new Error('down'); }],
        ['the sprint has no dates', async () => ({ reason: 'no_dates', team: null, people: [] })],
    ])('starts at once when %s', async (label, answer) => {
        capacityAnswer = answer;
        await start();
        expect(starts()).toHaveLength(1);
        expect(warning()).toBeNull();
    });

    it('starts without asking in a company that has no time estimates', async () => {
        await start({ planned: false });
        expect(reads()).toHaveLength(0);
        expect(starts()).toHaveLength(1);
    });

    it('waits two seconds for the check and no longer, and a second click starts nothing more', async () => {
        vi.useFakeTimers();
        capacityAnswer = () => new Promise(() => {});
        const wrapper = show(ListMenu, { headless: true, project: PROJECT, sprint: SPRINT }, [makeStore()]);
        wrapper.vm.run('start-sprint');
        wrapper.vm.run('start-sprint');
        await vi.advanceTimersByTimeAsync(1900);
        expect(starts()).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(200);
        expect(starts()).toHaveLength(1);
    });
});

describe('the capacity in the project header', () => {
    const header = async (sprint, { estimates = true } = {}) => {
        const store = createStore({ getters: {
            'projectData/sprints': () => ({ [PROJECT._id]: [sprint] }), 'projectData/folders': () => ({}), 'projectData/tasks': () => ({}),
            'settings/selectedCompany': () => ({ planFeature: { timeEstimateProjectApp: estimates } }), 'settings/companyUsers': () => []
        } });
        const wrapper = shallowMount(ProjectHeader, { props: { project: PROJECT, sprint }, global: { plugins: [i18n, store], stubs: { RouterLink: true, ListCapacity: false } } });
        await flushPromises();
        return wrapper.findComponent(SprintCapacityChip).exists();
    };
    const planned = { ...SPRINT, isScrum: true, state: 'planned' };

    it('shows for a planned and a running sprint alone', async () => {
        expect(await header(planned)).toBe(true);
        expect(await header({ ...planned, state: 'active' })).toBe(true);
        expect(await header({ ...planned, state: 'closed' })).toBe(false);
        expect(await header({ ...planned, isScrum: false })).toBe(false);
        expect(await header({ ...planned, isBacklog: true })).toBe(false);
        expect(await header(planned, { estimates: false })).toBe(false);
    });
});

/* The header hands its button to the shared menu, so both start places warn; a start of its own would skip the check. */
it('no component posts the start of a sprint by itself', async () => {
    const { readFileSync } = await import('fs');
    const header = readFileSync('src/components/organisms/SprinstList/SprintsList.vue', 'utf8');
    expect(header).not.toContain('sprints/start');
    expect(header).toContain("runListEntry('start-sprint')");
});
