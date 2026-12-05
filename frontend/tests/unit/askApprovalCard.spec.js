import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { createStore } from 'vuex';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));

import * as env from '@/config/env';
import AskApprovalCard from '@/views/Ai/AskApprovalCard.vue';
import { useAskConversation, forgetKeptConversations } from '@/views/Ai/useAskConversation';

const LinkStub = defineComponent({ name: 'RouterLink', props: { to: { type: [Object, String], required: true } }, setup: (props, { slots }) => () => h('a', { 'data-to': JSON.stringify(props.to) }, slots.default && slots.default()) });

const VIEW = {
    proposalId: 'p1', status: 'pending', revision: 2, inChat: true, read: false, app: 'Notion',
    card: { label: 'Connectors.tool.notionCreate', target: 'Notion', title: 'Minutes', text: 'Approved the budget.' },
    targets: [{ id: 'abc', title: 'Budget page' }, { id: 'xyz', title: '' }], delivery: null
};

const socket = () => {
    const handlers = {};
    return { handlers, on: vi.fn((name, fn) => { handlers[name] = fn; }), off: vi.fn((name) => { delete handlers[name]; }) };
};

const serve = (view, decided) => {
    let current = view;
    apiRequest.mockImplementation((type, url, body) => {
        if (type === 'get' && url === `${env.AI_ASK_APPROVALS}/p1`) return Promise.resolve({ data: { status: true, data: current } });
        if (type === 'post') {
            current = decided(url, body);
            return Promise.resolve({ data: { status: true, data: { remembered: body && body.chatDecision !== 'once' ? body.chatDecision : undefined } } });
        }
        return Promise.reject(new Error(`unexpected ${type} ${url}`));
    });
    return { set: (next) => { current = next; } };
};

const mountCard = async (live = socket()) => {
    const store = createStore({ modules: { settings: { namespaced: true, getters: { getSocketInstance: () => live } } } });
    const wrapper = mount(AskApprovalCard, { props: { proposal: { proposalId: 'p1', app: 'Notion' } }, global: { plugins: [store], provide: { $companyId: 'c1' }, stubs: { RouterLink: LinkStub } } });
    await flushPromises();
    return wrapper;
};

beforeEach(() => { apiRequest.mockReset(); });
afterEach(() => vi.useRealTimers());

describe('the approval card in the chat', () => {
    it('shows the app, the content, names for ids and the four buttons', async () => {
        serve(VIEW);
        const wrapper = await mountCard();
        expect(wrapper.find('[data-test="connector-card-title"]').text()).toBe('Minutes');
        expect(wrapper.find('[data-test="connector-card-text"]').text()).toBe('Approved the budget.');
        expect(wrapper.find('[data-test="ask-approval-targets"]').text()).toContain('Ask.approval_acts_on');
        expect(wrapper.find('[data-test="ask-approval-targets"]').text()).toContain('Ask.approval_name_unknown');
        expect(['always', 'chat', 'once', 'decline'].map((b) => wrapper.find(`[data-test="ask-approval-${b}"]`).exists())).toEqual([true, true, true, true]);
    });

    it.each([['always', 'always'], ['chat', 'chat'], ['once', 'once']])('%s approves with that choice and the card it showed', async (button, choice) => {
        serve(VIEW, () => ({ ...VIEW, status: 'approved', delivery: { ok: true, answer: '', error: '', link: 'https://notion.test/p' } }));
        const wrapper = await mountCard();
        await wrapper.find(`[data-test="ask-approval-${button}"]`).trigger('click');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('post', `${env.AGENT_PROPOSALS}/p1/approve`, { revision: 2, chatDecision: choice });
        expect(wrapper.find('[data-test="ask-approval-once"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="ask-approval-result"]').text()).toContain('Ask.approval_sent');
        expect(wrapper.find('[data-test="ask-approval-result"] a').attributes('href')).toBe('https://notion.test/p');
        expect(wrapper.find('[data-test="ask-approval-remembered"]').exists()).toBe(choice !== 'once');
    });

    it('declines with nothing else sent', async () => {
        serve(VIEW, () => ({ ...VIEW, status: 'declined' }));
        const wrapper = await mountCard();
        await wrapper.find('[data-test="ask-approval-decline"]').trigger('click');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('post', `${env.AGENT_PROPOSALS}/p1/decline`, {});
        expect(wrapper.find('[data-test="ask-approval-result"]').text()).toContain('Ask.approval_declined');
    });

    it('shows the app\'s reason when it refused', async () => {
        serve({ ...VIEW, status: 'approved', delivery: { ok: false, answer: '', error: 'validation failed', link: '' } });
        const wrapper = await mountCard();
        expect(wrapper.find('[data-test="ask-approval-result"]').text()).toContain('Ask.approval_not_sent');
    });

    it('has no Allow for this chat on a card outside a saved chat', async () => {
        serve({ ...VIEW, inChat: false });
        const wrapper = await mountCard();
        expect(wrapper.find('[data-test="ask-approval-chat"]').exists()).toBe(false);
    });

    it('follows a decision made in the Inbox', async () => {
        vi.useFakeTimers();
        const live = socket();
        const server = serve(VIEW);
        const wrapper = await mountCard(live);
        server.set({ ...VIEW, status: 'declined' });
        live.handlers.agentsChanged({ kind: 'proposal' });
        await vi.advanceTimersByTimeAsync(500);
        await flushPromises();
        expect(wrapper.find('[data-test="ask-approval-result"]').text()).toContain('Ask.approval_declined');
    });
});

describe('the open conversation', () => {
    afterEach(forgetKeptConversations);

    it('is kept when Ask is left for the Inbox and opened again', () => {
        const Probe = defineComponent({ setup: () => useAskConversation({ t: (k) => k, keepAs: 'c1:u1' }), render: () => null });
        const first = mount(Probe);
        first.vm.turns.push({ key: 'local-1', question: 'save a note', connectors: { proposals: [{ proposalId: 'p1' }] } });
        first.vm.threadId = 't1';
        first.unmount();
        const again = mount(Probe);
        expect(again.vm.turns).toHaveLength(1);
        expect(again.vm.threadId).toBe('t1');
    });

    it('is read back from the server after a reload, with its approval cards', async () => {
        const Probe = defineComponent({ setup: () => useAskConversation({ t: (k) => k, keepAs: 'c1:u1' }), render: () => null });
        const first = mount(Probe);
        first.vm.threadId = 't9';
        await flushPromises();
        expect(sessionStorage.getItem('ask.openThread:c1:u1')).toBe('t9');

        // A reload empties memory but not the tab's storage.
        const keptForTab = sessionStorage.getItem('ask.openThread:c1:u1');
        forgetKeptConversations();
        sessionStorage.setItem('ask.openThread:c1:u1', keptForTab);
        apiRequest.mockResolvedValue({ data: { status: true, data: { id: 't9', turns: [{ turnId: 'u1', question: 'save a note', answer: 'Waits below.', cited: [], proposals: ['p1'] }] } } });
        const again = mount(Probe);
        await again.vm.resumeOpen();
        expect(apiRequest).toHaveBeenCalledWith('get', `${env.AI_ASK_THREADS}/t9`);
        expect(again.vm.turns).toHaveLength(1);
        expect(again.vm.turns[0].connectors.proposals).toEqual([{ proposalId: 'p1' }]);
    });

    it('starts empty when the kept chat is gone, and forgets it', async () => {
        sessionStorage.setItem('ask.openThread:c1:u1', 'gone');
        apiRequest.mockResolvedValue({ data: { status: false, code: 'thread_not_found' } });
        const Probe = defineComponent({ setup: () => useAskConversation({ t: (k) => k, keepAs: 'c1:u1' }), render: () => null });
        const page = mount(Probe);
        await page.vm.resumeOpen();
        expect(page.vm.turns).toEqual([]);
        expect(sessionStorage.getItem('ask.openThread:c1:u1')).toBeNull();
    });
});
