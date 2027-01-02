/* The screens that show a day somebody picked, read west of UTC, where a stored midnight UTC is the evening before. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, shallowMount } from '@vue/test-utils';
import moment from 'moment';
import { ref } from 'vue';

const { apiRequest, getters, echo } = vi.hoisted(() => ({
    apiRequest: vi.fn(),
    getters: {},
    echo: (key, params) => (params && typeof params === 'object' ? `${key} ${JSON.stringify(params)}` : key),
}));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/store/index', () => ({ default: { getters: {} } }));
vi.mock('vuex', async (importOriginal) => ({ ...(await importOriginal()), useStore: () => ({ getters, commit: vi.fn(), dispatch: vi.fn() }) }));
vi.mock('vue-i18n', async (importOriginal) => ({ ...(await importOriginal()), useI18n: () => ({ t: echo, te: () => true }) }));
vi.mock('vue-router', () => ({
    useRoute: () => ({ query: {} }),
    useRouter: () => ({ push: vi.fn(() => Promise.resolve()), replace: vi.fn(() => Promise.resolve()), hasRoute: () => false }),
}));
vi.mock('@/composable', () => ({
    useMoment: () => ({ changeDateFormate: (value) => moment(value).format('YYYY-MM-DD') }),
    useGetterFunctions: () => ({ getUser: () => ({ Employee_Name: 'Ada' }) }),
    useCustomComposable: () => ({ changeText: (text) => text, checkPermission: () => null }),
}));
vi.mock('@/composable/agentProposals', () => ({ sendProposalDecision: vi.fn() }));
vi.mock('@/components/organisms/Header/helper', () => ({ useHelper: () => ({ openRoute: vi.fn() }) }));
vi.mock('@/components/organisms/Shell/shellState', () => ({ openPanel: vi.fn() }));
vi.mock('@/views/Timesheet/TimesheetTabs.vue', () => ({ default: { name: 'TimesheetTabs', render: () => null } }));
vi.mock('@/views/Settings/Members/helperMember.js', () => ({
    memberData: () => ({ getCompanyUsers: () => [{ userId: 'u2', status: 2, roleType: 3, Employee_Name: 'Ada' }] }),
}));

import TimeOff from '@/views/Settings/TimeOff/TimeOff.vue';
import Approvals from '@/views/Approvals/Approvals.vue';
import Inbox from '@/views/Inbox/Inbox.vue';
import PageDocument from '@/components/molecules/Pages/PageDocument.vue';
import PeopleDirectory from '@/views/People/PeopleDirectory.vue';
import BillingContract from '@/views/Billing/BillingContract.vue';
import BillingClientView from '@/views/Billing/BillingClientView.vue';

const LEAVE = {
    _id: 'l1', userId: 'u2', userName: 'Ada', type: 'casual', status: 'pending', totalDays: 2,
    startDate: '2026-12-03T00:00:00.000Z', endDate: '2026-12-04T00:00:00.000Z', createdAt: '2026-12-02T15:00:00.000Z',
};

let wrapper;
const answerWith = (rows) => apiRequest.mockImplementation((method, url) => Promise.resolve({
    status: 200,
    data: { status: true, data: rows(String(url)), total: 1 },
}));
const open = async (component, options = {}, how = mount) => {
    wrapper = how(component, { attachTo: document.body, ...options, global: { mocks: { $t: echo }, stubs: { UserProfile: true, ShellIcon: true }, ...options.global } });
    await flushPromises();
    return wrapper;
};

beforeEach(() => {
    vi.stubEnv('TZ', 'America/New_York');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 2, 10, 0) });
    getters['settings/companyUserDetail'] = { roleType: 1 };
    getters['settings/selectedCompany'] = { _id: 'c1' };
});
afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.useRealTimers();
    vi.unstubAllEnvs();
    apiRequest.mockReset();
});

describe('time off', () => {
    it('lists the days that were asked for', async () => {
        answerWith(() => [LEAVE]);
        expect((await open(TimeOff)).text()).toContain('2026-12-03 → 2026-12-04');
    });

    it('is approved by the days that were asked for, next to everyone else away then', async () => {
        const other = { ...LEAVE, _id: 'l2', userId: 'u3', userName: 'Sam', startDate: '2026-12-04T00:00:00.000Z', endDate: '2026-12-04T00:00:00.000Z' };
        answerWith((url) => (url.includes('status=pending') ? [LEAVE] : url.includes('status=approved') ? [other] : []));
        const card = (await open(Approvals)).find('.ap__card');
        expect(card.find('.ap__sub').text()).toBe('Time.leave_range {"range":"Dec 3–4","days":2}');
        expect(card.text()).toContain('Sam');
    });

    it('is asked for by the same days in the Inbox', async () => {
        const row = { sourceType: 'approval', sourceId: 'l1', kind: 'approval', key: 'pto_request', approvalType: 'pto', ptoType: 'casual', actorId: 'u2', unread: true, startDate: LEAVE.startDate, endDate: LEAVE.endDate, createdAt: LEAVE.createdAt };
        answerWith((url) => (url.endsWith('/counts') ? { primary: 1, other: 0, later: 0 } : { items: [row], approvals: [], proposals: [], hasMore: false, nextSkip: 0 }));
        expect((await open(Inbox)).text()).toContain('{"range":"3 Dec–4 Dec"}');
    });

    it('names the last day away in the directory', async () => {
        answerWith((url) => (url.includes('/pto') ? [{ ...LEAVE, status: 'approved' }] : []));
        await open(PeopleDirectory, { global: { mocks: { $t: echo }, stubs: { AvatarImage: true, ShellIcon: true }, provide: { $companyId: ref('c1'), $userId: ref('u1') } } });
        expect(wrapper.text()).toContain('Members.on_pto {"date":"Fri"}');
    });
});

describe('a doc\'s review date', () => {
    it('is the day that was picked, in the field and in the line under it', async () => {
        answerWith(() => ({ _id: 'p1', title: 'Handbook', isWiki: true, ownerId: 'u2', reviewDate: '2026-12-01T00:00:00.000Z', content: { html: '<p>Body</p>' } }));
        await open(PageDocument, { props: { pageId: 'p1' } }, shallowMount);
        expect(wrapper.find('.pd__date').element.value).toBe('2026-12-01');
        const day = new Date(2026, 11, 1).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
        expect(wrapper.find('.pd__review-text').text()).toContain(`"when":"${day}"`);
    });
});

describe('a milestone\'s due date', () => {
    it('is the day that was picked, in its row and in the span of the contract', async () => {
        const milestone = (id, dueDate) => ({ id, name: id, dueDate, amountMinor: 0, percentBp: 0, billingState: 'upcoming' });
        const data = {
            project: {}, contract: { billingMode: 'fixed', currencySymbol: '$' }, rollup: {}, profitability: { marginBp: null }, watch: [],
            milestones: [milestone('Design', Date.UTC(2026, 11, 1)), milestone('Build', Date.UTC(2027, 0, 15))],
        };
        await open(BillingContract, { props: { billing: { contract: { data }, saving: ref(false) } } });
        expect(wrapper.findAll('.billing__cell-due').map((cell) => cell.text())).toEqual(expect.arrayContaining(['Dec 1', 'Jan 15']));
        expect(wrapper.text()).toContain('"from":"Dec 1","to":"Jan 15"');
    });

    it('is the same day in the client\'s view', async () => {
        const data = {
            project: { name: 'Site' }, updates: [{ date: '2026-11-30', text: 'Started' }], waitingOnYou: [{ id: 's1', title: 'Logo', dueDate: '2026-12-05', waitingSince: '2026-12-02' }],
            progress: { complete: 0, total: 1, milestones: [{ id: 'm1', name: 'Design', dueDate: '2026-12-01', completedDate: '', percent: 0, state: 'upcoming' }] },
            invoices: [{ number: 'INV-1', label: 'Design', status: 'sent', issuedDate: '2026-12-01', dueDate: '2026-12-31', amount: 1, currency: 'USD', payable: true }],
        };
        await open(BillingClientView, { props: { billing: { contract: { data: null }, clientView: { data, loading: false }, loadClientView: vi.fn() } } });
        const text = wrapper.text();
        ['"date":"DEC 1"', 'NOV 30', '"date":"Dec 2"', '"date":"Dec 5"', '"date":"Dec 31"'].forEach((part) => expect(text).toContain(part));
    });
});
