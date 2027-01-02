import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterLinkStub, flushPromises, mount } from '@vue/test-utils';

const { apiRequestWithoutCompnay, route } = vi.hoisted(() => ({
    apiRequestWithoutCompnay: vi.fn(),
    route: { query: {} }
}));

vi.mock('@/services', () => ({ apiRequestWithoutCompnay }));
vi.mock('vue-router', () => ({ useRoute: () => route }));
vi.mock('js-cookie', () => ({ default: { get: () => 'refresh.token.value' } }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/components/templates/AuthShell/AuthShell.vue', () => ({ default: { name: 'AuthShell', template: '<div><slot /></div>' } }));

import TrackerLogin from '@/views/Authentication/TrackerLogin/TrackerLogin.vue';

const CODE = 'Q2l0eS1jb2RlLWZvci10aGUtdHJhY2tlci1zaWduLWlu';
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const originalLocation = window.location;

const mountPage = () => mount(TrackerLogin, { global: { stubs: { RouterLink: RouterLinkStub } } });

const open = async (query = {}) => {
    route.query = query;
    const wrapper = mountPage();
    await flushPromises();
    return wrapper;
};

describe('TrackerLogin', () => {
    beforeEach(() => {
        apiRequestWithoutCompnay.mockReset();
        route.query = {};
        Object.defineProperty(window, 'location', { configurable: true, value: { href: '' } });
    });
    afterEach(() => {
        Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    });

    it('asks for no code until the person clicks Continue', async () => {
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open();
        expect(apiRequestWithoutCompnay).not.toHaveBeenCalled();
        expect(window.location.href).toBe('');

        await wrapper.find('button').trigger('click');
        await flushPromises();
        expect(apiRequestWithoutCompnay).toHaveBeenCalledTimes(1);
    });

    it('opens the tracker with a one-time code and never the refresh token', async () => {
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open();
        await wrapper.find('button').trigger('click');
        await flushPromises();

        expect(apiRequestWithoutCompnay).toHaveBeenCalledWith('post', '/api/v2/auth/tracker-code', {});
        expect(window.location.href).toBe(`myapp://authorize?client_id=user-1&code=${CODE}`);
        expect(window.location.href).not.toContain('refresh.token.value');
    });

    it('binds the code to the challenge the tracker opened the page with', async () => {
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open({ code_challenge: CHALLENGE });
        await wrapper.find('button').trigger('click');
        await flushPromises();

        expect(apiRequestWithoutCompnay).toHaveBeenCalledWith('post', '/api/v2/auth/tracker-code', { codeChallenge: CHALLENGE });
        expect(window.location.href).toBe(`myapp://authorize?client_id=user-1&code=${CODE}`);
    });

    it('sends the code back on the link the tracker named', async () => {
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open({ code_challenge: CHALLENGE, scheme: 'alianhub-tracker' });
        await wrapper.find('button').trigger('click');
        await flushPromises();

        expect(window.location.href).toBe(`alianhub-tracker://authorize?client_id=user-1&code=${CODE}`);
    });

    it('hands back the state and this workspace to a tracker that sent a state', async () => {
        const state = 'k3V9xQ2mT7pL1sW8nB4yR6';
        Object.defineProperty(window, 'location', { configurable: true, value: { href: '', origin: 'https://abb.alianhub.com' } });
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open({ code_challenge: CHALLENGE, scheme: 'alianhub-tracker', state });
        await wrapper.find('button').trigger('click');
        await flushPromises();

        expect(window.location.href).toBe(
            `alianhub-tracker://authorize?client_id=user-1&code=${CODE}&state=${state}&workspace=${encodeURIComponent('https://abb.alianhub.com')}`
        );
    });

    it('names a workspace served under a path with that path', async () => {
        const state = 'k3V9xQ2mT7pL1sW8nB4yR6';
        Object.defineProperty(window, 'location', { configurable: true, value: { href: '', origin: 'https://example.com', pathname: '/team/' } });
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open({ code_challenge: CHALLENGE, scheme: 'alianhub-tracker', state });
        await wrapper.find('button').trigger('click');
        await flushPromises();

        expect(window.location.href).toContain(`&workspace=${encodeURIComponent('https://example.com/team')}`);
    });

    it('drops a malformed state and names no workspace', async () => {
        Object.defineProperty(window, 'location', { configurable: true, value: { href: '', origin: 'https://abb.alianhub.com' } });
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open({ code_challenge: CHALLENGE, scheme: 'alianhub-tracker', state: 'short&x=1' });
        await wrapper.find('button').trigger('click');
        await flushPromises();

        expect(window.location.href).toBe(`alianhub-tracker://authorize?client_id=user-1&code=${CODE}`);
    });

    it('never sends the code to a link outside the tracker\'s own', async () => {
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open({ code_challenge: CHALLENGE, scheme: 'https' });
        await wrapper.find('button').trigger('click');
        await flushPromises();

        expect(window.location.href).toBe(`myapp://authorize?client_id=user-1&code=${CODE}`);
    });

    it('sends the code back to AlianHub Agents and names it on the page', async () => {
        const state = 'k3V9xQ2mT7pL1sW8nB4yR6';
        Object.defineProperty(window, 'location', { configurable: true, value: { href: '', origin: 'http://localhost:4000' } });
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open({ code_challenge: CHALLENGE, scheme: 'alianhub-agents', state });
        expect(wrapper.find('h2').text()).toBe('Auth.agents_title');
        await wrapper.find('button').trigger('click');
        await flushPromises();

        expect(window.location.href).toBe(
            `alianhub-agents://authorize?client_id=user-1&code=${CODE}&state=${state}&workspace=${encodeURIComponent('http://localhost:4000')}`
        );
    });

    it('keeps the tracker name for the tracker', async () => {
        const wrapper = await open({ scheme: 'alianhub-tracker' });
        expect(wrapper.find('h2').text()).toBe('Auth.tracker_title');
    });

    it('asks for a fresh code each time Continue is clicked', async () => {
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = await open();
        await wrapper.find('button').trigger('click');
        await flushPromises();
        await wrapper.find('button').trigger('click');
        await flushPromises();
        expect(apiRequestWithoutCompnay).toHaveBeenCalledTimes(2);
    });

    it('shows an error and does not open the tracker when no code comes back', async () => {
        apiRequestWithoutCompnay.mockRejectedValue(new Error('offline'));
        const wrapper = await open();
        await wrapper.find('button').trigger('click');
        await flushPromises();
        expect(window.location.href).toBe('');
        expect(wrapper.find('[data-test="tracker-code-error"]').exists()).toBe(true);
    });
});

describe('TrackerLogin when the tracker does not open', () => {
    const openAndContinue = async () => {
        apiRequestWithoutCompnay.mockResolvedValue({ data: { status: true, data: { code: CODE } } });
        const wrapper = mountPage();
        await wrapper.find('button').trigger('click');
        await flushPromises();
        return wrapper;
    };
    const hint = (wrapper) => wrapper.find('[data-test="tracker-not-opened"]');

    beforeEach(() => {
        vi.useFakeTimers();
        apiRequestWithoutCompnay.mockReset();
        route.query = {};
        Object.defineProperty(window, 'location', { configurable: true, value: { href: '' } });
    });
    afterEach(() => {
        vi.useRealTimers();
        Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
        delete document.hidden;
    });

    it('points to the tracker download after a couple of seconds', async () => {
        const wrapper = await openAndContinue();
        await vi.advanceTimersByTimeAsync(1000);
        expect(hint(wrapper).exists()).toBe(false);

        await vi.advanceTimersByTimeAsync(4000);
        expect(hint(wrapper).exists()).toBe(true);
        expect(hint(wrapper).findComponent(RouterLinkStub).props('to')).toEqual({ name: 'Time Tracking', params: { cid: 'company-1' } });
    });

    it('stays quiet when the page loses focus to the tracker', async () => {
        const wrapper = await openAndContinue();
        window.dispatchEvent(new Event('blur'));
        await vi.advanceTimersByTimeAsync(5000);
        expect(hint(wrapper).exists()).toBe(false);
    });

    it('stays quiet when the page is hidden', async () => {
        const wrapper = await openAndContinue();
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(5000);
        expect(hint(wrapper).exists()).toBe(false);
    });

    it('stops waiting when the page goes away', async () => {
        const wrapper = await openAndContinue();
        expect(vi.getTimerCount()).toBe(1);
        wrapper.unmount();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('points AlianHub Agents back to the app instead of the tracker download', async () => {
        route.query = { scheme: 'alianhub-agents' };
        const wrapper = await openAndContinue();
        await vi.advanceTimersByTimeAsync(5000);
        expect(hint(wrapper).text()).toBe('Auth.agents_nothing_happened');
        expect(hint(wrapper).findComponent(RouterLinkStub).exists()).toBe(false);
    });

    it('says nothing about a download when no code came back', async () => {
        apiRequestWithoutCompnay.mockRejectedValue(new Error('offline'));
        const wrapper = mountPage();
        await wrapper.find('button').trigger('click');
        await flushPromises();
        await vi.advanceTimersByTimeAsync(5000);
        expect(hint(wrapper).exists()).toBe(false);
    });
});
