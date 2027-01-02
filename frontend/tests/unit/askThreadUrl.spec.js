import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/components/molecules/AiUnavailable/AiModelNotice.vue', () => ({ default: { name: 'AiModelNotice', render: () => null } }));
vi.mock('@/components/organisms/MainChat/MainChatRecorder.vue', () => ({ default: { name: 'MainChatRecorder', render: () => null } }));
vi.mock('@/views/Ai/AiSidebar.vue', () => ({ default: { name: 'AiSidebar', render: () => null } }));
vi.mock('@/components/molecules/Pages/useDocRights', () => ({ useDocRights: () => ({ writesDocs: ref(true) }) }));
vi.mock('@/views/Ai/agentAccess', () => ({ useAgentAccess: () => ({ canManage: ref(false), canBuild: ref(false), seesSkills: ref(true) }) }));
vi.mock('@/views/Ai/useAgents', () => ({
    reasonOf: (error, key) => key,
    autonomyOf: () => ({ key: 'suggest' }),
    useAgents: () => ({ spend: ref({}), skillManifest: ref([]), loadSkills: vi.fn(async () => []), loadSpend: vi.fn() })
}));
vi.mock('@/views/Ai/useParity', () => ({
    useParity: () => ({
        agents: ref([]), registryManifest: ref({}), runs: ref([]), routable: ref([]),
        loadAgents: vi.fn(), loadRegistry: vi.fn(), loadRuns: vi.fn(), loadRoutable: vi.fn(), startRun: vi.fn()
    })
}));

import AskPage from '@/views/Ai/AskPage.vue';
import aiRoutes from '@/router/ai';
import { forgetKeptConversations } from '@/views/Ai/useAskConversation';
import * as env from '@/config/env';

const THREADS = { th9: { id: 'th9', title: 'Budget', turns: [{ turnId: 'a', question: 'what is the budget', answer: 'It is 12k.', mode: 'ask', cited: [] }] } };

const answered = () => {
    const queue = [new TextEncoder().encode(`data: ${JSON.stringify({ event: 'done', configured: true, mode: 'ask', threadId: 'th1', turnId: 'tu1', answer: '12k.', cited: [], sources: [] })}\n\n`)];
    return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => 'text/event-stream; charset=utf-8' },
        body: { getReader: () => ({ read: () => Promise.resolve(queue.length ? { done: false, value: queue.shift() } : { done: true }), cancel: vi.fn() }) }
    });
};

const serve = () => apiRequest.mockImplementation((type, url, body) => {
    if (type === 'get' && url === env.AI_ASK_THREADS) {
        return Promise.resolve({ data: { status: true, data: { threads: [
            { id: 'th9', title: 'Budget', turns: 1, lastTurnAt: '2026-12-02T10:00:00Z', pinnedAt: null },
            { id: 'th8', title: 'Hiring', turns: 1, lastTurnAt: '2026-12-01T10:00:00Z', pinnedAt: null }
        ] } } });
    }
    if (type === 'get' && String(url).startsWith(`${env.AI_ASK_THREADS}/`)) {
        const thread = THREADS[String(url).split('/').pop()];
        return Promise.resolve({ data: thread ? { status: true, data: thread } : { status: false, code: 'thread_not_found' } });
    }
    if (type === 'delete') return Promise.resolve({ data: { status: true } });
    if (type === 'put') {
        const saved = { id: String(url).split('/').pop(), ...(body.title ? { title: body.title } : {}) };
        if ('pinned' in body) saved.pinnedAt = body.pinned ? '2026-12-02T12:00:00Z' : null;
        return Promise.resolve({ data: { status: true, data: saved } });
    }
    return Promise.resolve({ data: { status: true, data: {} } });
});

let wrapper;
let router;

const openAt = async (path) => {
    router = createRouter({ history: createMemoryHistory(), routes: [aiRoutes.find((route) => route.name === 'AiAsk')] });
    router.push(path);
    await router.isReady();
    wrapper = mount(AskPage, { attachTo: document.body, global: { plugins: [router], stubs: { RouterLink: true, teleport: true } } });
    await flushPromises();
};

const at = () => router.currentRoute.value.path;
const turns = () => wrapper.findAll('[data-test="ask-turn"]');
const click = async (name) => {
    await wrapper.find(`[data-test="${name}"]`).trigger('click');
    await flushPromises();
};

beforeEach(() => {
    apiRequest.mockReset();
    serve();
    sessionStorage.clear();
    forgetKeptConversations();
});
afterEach(() => {
    if (wrapper) wrapper.unmount();
    wrapper = null;
    vi.unstubAllGlobals();
});

describe('the thread id in the Ask address', () => {
    it('appears once a new thread is created', async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(answered));
        await openAt('/c1/ai/ask');
        const box = wrapper.find('#land-q');
        await box.setValue('what is the budget');
        await box.trigger('keydown', { key: 'Enter' });
        await flushPromises();
        expect(at()).toBe('/c1/ai/ask/th1');
        expect(turns()).toHaveLength(1);
    });

    it('follows the thread opened from the list, a new thread and the back button', async () => {
        await openAt('/c1/ai/ask');
        await click('ask-history-toggle');
        await click('ask-history-open');
        expect(at()).toBe('/c1/ai/ask/th9');
        expect(turns()).toHaveLength(1);

        await click('ask-add-new-thread');
        expect(at()).toBe('/c1/ai/ask');
        expect(turns()).toHaveLength(0);

        router.back();
        await flushPromises();
        expect(at()).toBe('/c1/ai/ask/th9');
        expect(turns()).toHaveLength(1);
    });

    it('opens the thread a link names', async () => {
        await openAt('/c1/ai/ask/th9');
        expect(apiRequest).toHaveBeenCalledWith('get', `${env.AI_ASK_THREADS}/th9`);
        expect(turns()).toHaveLength(1);
        expect(at()).toBe('/c1/ai/ask/th9');
    });

    it('drops an id that cannot be opened', async () => {
        await openAt('/c1/ai/ask/gone');
        expect(at()).toBe('/c1/ai/ask');
        expect(turns()).toHaveLength(0);
        expect(wrapper.find('.ah-field__error').exists()).toBe(true);
    });

    it('pins a thread to the top, unpins it and renames it from the row menu', async () => {
        await openAt('/c1/ai/ask');
        await click('ask-history-toggle');
        const names = () => wrapper.findAll('[data-test="ask-history-open"]').map((row) => row.text());
        const menuOf = async (row) => {
            await wrapper.findAll('[data-test="ask-history-more"]')[row].trigger('click');
            await flushPromises();
        };
        expect(names()).toEqual(['Budget', 'Hiring']);

        await menuOf(1);
        expect(wrapper.find('[data-test="ask-history-pin"]').text()).toBe('Ask.thread_pin');
        await click('ask-history-pin');
        expect(apiRequest).toHaveBeenCalledWith('put', `${env.AI_ASK_THREADS}/th8`, { pinned: true });
        expect(names()).toEqual(['Hiring', 'Budget']);
        expect(wrapper.find('[data-test="ask-pinned-list"]').text()).toBe('Hiring');
        expect(wrapper.find('[data-test="ask-all-list"]').text()).toBe('Budget');

        await menuOf(0);
        expect(wrapper.find('[data-test="ask-history-pin"]').text()).toBe('Ask.thread_unpin');
        await click('ask-history-rename');
        const box = wrapper.find('[data-test="ask-history-rename-box"]');
        await box.setValue('Hiring plan');
        await box.trigger('keydown', { key: 'Enter' });
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('put', `${env.AI_ASK_THREADS}/th8`, { title: 'Hiring plan' });
        expect(names()).toEqual(['Hiring plan', 'Budget']);

        await click('ask-history-unpin');
        expect(apiRequest).toHaveBeenCalledWith('put', `${env.AI_ASK_THREADS}/th8`, { pinned: false });
        expect(names()).toEqual(['Budget', 'Hiring plan']);
        expect(wrapper.find('[data-test="ask-pinned-list"]').exists()).toBe(false);
    });

    it('works from the keyboard: F, the sidebar, the arrows, Ctrl+D with the dialog, and a new thread', async () => {
        const key = async (target, init) => {
            target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
            await flushPromises();
        };
        const rowOfFocus = () => document.activeElement.closest('[data-thread-id]')?.dataset.threadId;
        await openAt('/c1/ai/ask/th9');
        expect(document.activeElement.id).toBe('land-q');

        document.activeElement.blur();
        await key(document.body, { key: 'f' });
        expect(document.activeElement.id).toBe('land-q');
        expect(wrapper.find('#land-q').element.value).toBe('');

        await key(document.activeElement, { key: 'S', ctrlKey: true, shiftKey: true });
        expect(wrapper.find('[data-test="ask-history-toggle"]').attributes('aria-expanded')).toBe('true');
        expect(rowOfFocus()).toBe('th9');

        await key(document.activeElement, { key: 'ArrowDown' });
        expect(rowOfFocus()).toBe('th8');
        await key(document.activeElement, { key: 'ArrowUp' });
        await key(document.activeElement, { key: 'ArrowDown' });
        expect(rowOfFocus()).toBe('th8');

        await key(document.activeElement, { key: 'd', ctrlKey: true });
        expect(wrapper.find('[data-test="ask-delete-dialog"]').exists()).toBe(true);
        expect(document.activeElement.dataset.test).toBe('ask-delete-cancel');
        await key(document.activeElement, { key: 'ArrowRight' });
        expect(document.activeElement.dataset.test).toBe('ask-delete-confirm');
        await key(document.activeElement, { key: 'Enter' });
        expect(apiRequest).toHaveBeenCalledWith('delete', `${env.AI_ASK_THREADS}/th8`);
        expect(wrapper.find('[data-test="ask-delete-dialog"]').exists()).toBe(false);

        await key(document.body, { key: 'O', ctrlKey: true, shiftKey: true });
        expect(at()).toBe('/c1/ai/ask');
        expect(turns()).toHaveLength(0);
    });

    it('leaves Ctrl+D to the browser anywhere but a thread row', async () => {
        await openAt('/c1/ai/ask/th9');
        const event = new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true, cancelable: true });
        document.getElementById('land-q').dispatchEvent(event);
        await flushPromises();
        expect(event.defaultPrevented).toBe(false);
        expect(wrapper.find('[data-test="ask-delete-dialog"]').exists()).toBe(false);
    });

    it('is removed when the open thread is deleted', async () => {
        await openAt('/c1/ai/ask/th9');
        await click('ask-history-toggle');
        await click('ask-history-more');
        await click('ask-history-delete');
        await click('ask-delete-confirm');
        expect(at()).toBe('/c1/ai/ask');
        expect(turns()).toHaveLength(0);
    });
});
