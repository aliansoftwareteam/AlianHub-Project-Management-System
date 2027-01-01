import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { ref } from 'vue';
import en from '@/locales/en';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { cid: 'c1' } }) }));

import MainChatAgentJobs from '@/components/organisms/MainChat/MainChatAgentJobs.vue';
import { fetchAgentJobs } from '@/views/Ai/useRunnableAgents';

const job = (runId, over = {}) => ({ runId, agentId: 'a1', status: 'done', note: `Write ${runId}`, taskId: 't1', turns: 2, ...over });
const turns = [
    { from: 'person', agentId: null, agentName: '', text: 'Make it shorter.', at: '2026-12-22T09:00:00.000Z' },
    { from: 'agent', agentId: 'a1', agentName: 'Writer', text: 'Done,\ntwo lines.', at: '2026-12-22T09:01:00.000Z' },
];

let wrapper;
let handlers;
const mountIt = async (jobs) => {
    handlers = {};
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
    wrapper = mount(MainChatAgentJobs, {
        props: { jobs, agentName: 'Writer' },
        global: { plugins: [i18n], mocks: { $t: i18n.global.t }, stubs: { RouterLink: RouterLinkStub, 'router-link': RouterLinkStub, ShellIcon: true }, provide: { $socket: ref({ on: (e, fn) => { handlers[e] = fn; }, off: vi.fn() }) } },
    });
    await flushPromises();
    return wrapper;
};

beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockImplementation(() => Promise.resolve({ data: { status: true, data: { runId: 'r1', turns } } }));
});
afterEach(() => { wrapper?.unmount(); wrapper = null; });

describe('a PC job\'s conversation in the agent chat', () => {
    it('lists the jobs with their status and how many turns', async () => {
        await mountIt([job('r1'), job('r2', { status: 'running', turns: 1 })]);
        const items = wrapper.findAll('[data-test="agent-job"]');
        expect(items.map((i) => i.text())).toEqual(['Write r1Done · 2 turns', 'Write r2Running · 1 turn']);
    });

    it('shows a job\'s turns read-only, with no box to write in, and links to the job\'s details', async () => {
        await mountIt([job('r1')]);
        await wrapper.find('[data-test="agent-job"]').trigger('click');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('get', '/api/v2/agents/runs/r1/talk');
        expect(wrapper.findAll('[data-test="agent-job-turn"]').map((t) => t.text())).toEqual(['YouMake it shorter.', 'WriterDone,\ntwo lines.']);
        expect(wrapper.find('[data-test="agent-job-read-only"]').text()).toBe(en.Chat.jobs_read_only);
        expect(wrapper.find('textarea').exists()).toBe(false);
        expect(wrapper.find('input').exists()).toBe(false);
        expect(wrapper.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'AiRun', params: { cid: 'c1', runId: 'r1' } });
        expect(apiRequest.mock.calls.every(([type]) => type === 'get')).toBe(true);
    });

    it('reads the turns again when the PC adds one, and goes back to the list', async () => {
        await mountIt([job('r1')]);
        await wrapper.find('[data-test="agent-job"]').trigger('click');
        await flushPromises();
        handlers.agentsChanged({ kind: 'run.talk', runId: 'r1' });
        handlers.agentsChanged({ kind: 'run.talk', runId: 'other' });
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledTimes(2);
        await wrapper.find('[data-test="agent-jobs-back"]').trigger('click');
        expect(wrapper.findAll('[data-test="agent-job"]')).toHaveLength(1);
    });

    it('says why when the server refuses the conversation', async () => {
        apiRequest.mockImplementation(() => Promise.reject(Object.assign(new Error('x'), { response: { data: { statusText: 'Run not found.' } } })));
        await mountIt([job('r1')]);
        await wrapper.find('[data-test="agent-job"]').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-test="agent-job-error"]').text()).toBe('Run not found.');
    });

    it('says it in our own words when the connection failed, and not on the next job', async () => {
        apiRequest.mockImplementation((type, url) => (url.includes('/r1/') ? Promise.reject(new Error('Network Error')) : new Promise(() => {})));
        await mountIt([job('r1'), job('r2')]);
        await wrapper.findAll('[data-test="agent-job"]')[0].trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-test="agent-job-error"]').text()).toBe(en.Chat.jobs_load_failed);
        await wrapper.find('[data-test="agent-jobs-back"]').trigger('click');
        await wrapper.findAll('[data-test="agent-job"]')[1].trigger('click');
        expect(wrapper.find('[data-test="agent-job-error"]').exists()).toBe(false);
    });

    it('shows the conversation of the job that is open when another job\'s comes in later', async () => {
        const answers = {};
        apiRequest.mockImplementation((type, url) => new Promise((resolve) => { answers[url.split('/').at(-2)] = resolve; }));
        const talkOf = (text) => ({ data: { status: true, data: { turns: [{ from: 'agent', agentName: 'Writer', text }] } } });
        await mountIt([job('r1'), job('r2')]);
        await wrapper.findAll('[data-test="agent-job"]')[0].trigger('click');
        await wrapper.find('[data-test="agent-jobs-back"]').trigger('click');
        await wrapper.findAll('[data-test="agent-job"]')[1].trigger('click');
        answers.r2(talkOf('From the second job'));
        await flushPromises();
        answers.r1(talkOf('From the first job'));
        await flushPromises();
        expect(wrapper.findAll('[data-test="agent-job-turn"]').map((turn) => turn.text())).toEqual(['WriterFrom the second job']);
    });

    it('keeps the conversation on screen when reading it again fails', async () => {
        await mountIt([job('r1')]);
        await wrapper.find('[data-test="agent-job"]').trigger('click');
        await flushPromises();
        apiRequest.mockImplementation(() => Promise.reject(new Error('Network Error')));
        handlers.agentsChanged({ kind: 'run.talk', runId: 'r1' });
        await flushPromises();
        expect(wrapper.find('[data-test="agent-job-error"]').exists()).toBe(false);
        expect(wrapper.findAll('[data-test="agent-job-turn"]')).toHaveLength(2);
    });

    it('asks the server for the caller\'s own jobs of the agent, and none without an agent', async () => {
        apiRequest.mockImplementation(() => Promise.resolve({ data: { status: true, data: { jobs: [job('r1')] } } }));
        expect(await fetchAgentJobs('a1')).toEqual([job('r1')]);
        expect(apiRequest).toHaveBeenCalledWith('get', '/api/v2/agents/chat/jobs?agentId=a1');
        expect(await fetchAgentJobs('')).toEqual([]);
        apiRequest.mockImplementation(() => Promise.reject(new Error('Network Error')));
        expect(await fetchAgentJobs('a1')).toBeNull();
    });
});
