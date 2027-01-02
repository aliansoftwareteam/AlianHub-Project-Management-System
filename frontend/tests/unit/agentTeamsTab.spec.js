import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { config, flushPromises, mount } from '@vue/test-utils';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest, apiRequestWithoutCompnay: vi.fn() }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));

import AgentTeams from '@/views/Ai/AgentTeams.vue';
import { fullText } from '@/utils/clockText';
import en from '@/locales/en.js';

const i18n = config.global.plugins[0];
i18n.global.setLocaleMessage('en', en);
const t = i18n.global.t;

const URL = '/api/v2/agents/teams';
const ok = (data) => Promise.resolve({ data: { status: true, data } });
const member = (over) => ({ _id: 'a1', name: 'Lena', role: 'lead', heldBack: '', roleName: '', skills: [], ...over });
const BLOG = {
    _id: 't1', name: 'Blog team', description: 'Writes and checks the launch posts.', openJobs: 1, waitingForAdmin: true,
    agents: [
        member({ _id: 'a1', name: 'Lena', role: 'lead', roleName: 'Content lead', skills: [{ key: 'blog.outline', name: 'Outline a post' }] }),
        member({ _id: 'a2', name: 'Wes', role: 'helper', heldBack: 'not_approved', skills: [{ key: 'blog.outline', name: 'Outline a post' }, { key: 'copy.check', name: 'Check the copy' }] }),
        member({ _id: 'a3', name: '', role: 'helper', heldBack: 'deleted' }),
    ],
    lastJob: { _id: 'r1', status: 'done', note: 'Write the launch post', task: { _id: 'k1', key: 'WEB-7', name: 'Launch post' }, at: '2026-12-20T15:12:00.000Z' },
};
const QUIET = { _id: 't2', name: 'Quiet team', description: '', openJobs: 0, waitingForAdmin: false, agents: [member({ _id: 'a4', name: 'Rae' }), member({ _id: 'a5', name: 'Sam', role: 'helper', heldBack: 'paused' })], lastJob: null };

const serve = (answer) => apiRequest.mockImplementation((method, url) => (method === 'get' && url === URL ? answer() : ok({})));
const open = async (answer, provide = {}) => {
    serve(answer);
    const wrapper = mount(AgentTeams, { global: { mocks: { $t: t }, provide: { $companyId: 'c1', ...provide }, stubs: { 'router-link': { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' } } } });
    await flushPromises();
    return wrapper;
};
const liveSocket = () => {
    const listeners = {};
    const socket = { on: vi.fn((event, handler) => { listeners[event] = handler; }), off: vi.fn() };
    return { listeners, socket, provide: { $socket: ref(socket) } };
};
const gets = () => apiRequest.mock.calls.filter(([method, url]) => method === 'get' && url === URL).length;

beforeEach(() => { apiRequest.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

describe('the Teams tab on the AI Agents page', () => {
    it('shows each team made in the app with its lead, helpers, skills and last job', async () => {
        const wrapper = await open(() => ok({ teams: [BLOG, QUIET] }));
        const cards = wrapper.findAll('[data-test="team"]');
        expect(cards).toHaveLength(2);
        const blog = cards[0];
        expect(blog.text()).toContain('Blog team');
        expect(blog.text()).toContain('Writes and checks the launch posts.');
        expect(blog.get('[data-test="team-working"]').text()).toBe(t('AgentTeams.working'));
        expect(blog.get('[data-test="team-waiting"]').text()).toBe(t('AgentTeams.waiting_admin'));
        const rows = blog.findAll('.ai-team__member').map((row) => Array.from(row.element.children, (part) => part.textContent.trim()));
        expect(rows).toEqual([
            [t('AgentTeams.role_lead'), 'Lena', 'Content lead'],
            [t('AgentTeams.role_helper'), 'Wes', t('AgentTeams.held_not_approved')],
            [t('AgentTeams.role_helper'), t('AgentTeams.removed')],
        ]);
        expect(JSON.parse(blog.find('.ai-team__member a').attributes('data-to'))).toEqual({ name: 'AiAgent', params: { cid: 'c1', id: 'a1' } });
        expect(blog.findAll('.ai-team__member a')).toHaveLength(2);
        expect(blog.findAll('[data-test="team-skills"] .ah-chip').map((chip) => chip.text())).toEqual(['Outline a post', 'Check the copy']);
        const last = blog.get('[data-test="team-last-job"]').text();
        expect(last).toContain('WEB-7 Launch post');
        expect(last).toContain(t('Ai.run_status_done'));
        expect(last).toContain(fullText(BLOG.lastJob.at));
    });

    it('says when a team has no skills and has never worked', async () => {
        const wrapper = await open(() => ok({ teams: [QUIET] }));
        const card = wrapper.get('[data-test="team"]');
        expect(card.find('[data-test="team-working"]').exists()).toBe(false);
        expect(card.get('[data-test="team-skills"]').text()).toBe(t('AgentTeams.skills_none'));
        expect(card.get('[data-test="team-last-job"]').text()).toContain(t('AgentTeams.last_job_none'));
        expect(card.text()).toContain(t('AgentTeams.held_paused'));
    });

    it('shows the words of a job that has no task, and a plain line when it has neither', async () => {
        const words = { ...QUIET, lastJob: { _id: 'r2', status: 'running', note: 'Tidy the notes', task: null, at: '2026-12-21T09:00:00.000Z' } };
        const bare = { ...QUIET, _id: 't3', lastJob: { _id: 'r3', status: 'failed', note: '', task: null, at: null } };
        const wrapper = await open(() => ok({ teams: [words, bare] }));
        const [first, second] = wrapper.findAll('[data-test="team-last-job"]').map((part) => part.text());
        expect(first).toContain('Tidy the notes');
        expect(first).toContain(t('Ai.run_status_running'));
        expect(second).toContain(t('AgentTeams.last_job_untitled'));
        expect(second).toContain(t('Ai.run_status_failed'));
    });

    it('says how to make a team when there is none', async () => {
        const wrapper = await open(() => ok({ teams: [] }));
        expect(wrapper.get('[data-test="teams-empty"]').text()).toContain(t('AgentTeams.empty_title'));
        expect(wrapper.find('[data-test="team"]').exists()).toBe(false);
    });

    it('says when the teams cannot be read, and reads them again on Try again', async () => {
        let fail = true;
        const wrapper = await open(() => (fail ? Promise.reject(new Error('Network Error')) : ok({ teams: [QUIET] })));
        expect(wrapper.get('[data-test="teams-failed"]').text()).toContain(t('AgentTeams.load_failed'));
        fail = false;
        await wrapper.get('[data-test="teams-failed"] button').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-test="teams-failed"]').exists()).toBe(false);
        expect(wrapper.findAll('[data-test="team"]')).toHaveLength(1);
    });

    it('reads the teams again when a team or one of its jobs changes, once for a burst, and not for other changes', async () => {
        vi.useFakeTimers();
        const live = liveSocket();
        let teams = [QUIET];
        const wrapper = await open(() => ok({ teams }), live.provide);
        expect(gets()).toBe(1);
        teams = [QUIET, BLOG];
        live.listeners.agentsChanged({ kind: 'policy' });
        await vi.advanceTimersByTimeAsync(1000);
        expect(gets()).toBe(1);
        live.listeners.agentsChanged({ kind: 'teams.changed', teamId: 't1' });
        live.listeners.agentsChanged({ kind: 'run' });
        live.listeners.agentsChanged({ kind: 'run.waiting', runId: 'r9' });
        await vi.advanceTimersByTimeAsync(1000);
        expect(gets()).toBe(2);
        expect(wrapper.findAll('[data-test="team"]')).toHaveLength(2);
        wrapper.unmount();
        expect(live.socket.off).toHaveBeenCalledWith('agentsChanged', expect.any(Function));
    });
});
