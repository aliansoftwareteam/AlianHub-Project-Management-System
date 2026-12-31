import { beforeEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { createI18n } from 'vue-i18n';
import { reactive } from 'vue';

const apiRequest = vi.fn();
const route = reactive({ name: 'Apps', params: { cid: 'c1' }, query: {}, fullPath: '/c1/apps' });
const router = { push: vi.fn(), back: vi.fn(), resolve: () => ({ matched: [] }) };

vi.mock('@/services', () => ({ apiRequest: (...args) => apiRequest(...args) }));
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }));
vi.mock('@/composable/useAppVersion', () => ({ useAppVersion: () => ({ version: { value: '1.0.0' } }) }));

import en from '@/locales/en';
import plugins from '@/store/Plugins';
import { shellState } from '@/components/organisms/Shell/shellState';
import AppsPage from '@/views/Marketplace/AppsPage.vue';
import PluginPage from '@/views/Marketplace/PluginPage.vue';

const OWNER = 1;
const MEMBER = 3;
const GUEST = 0;
const app = (n, extra = {}) => ({ pluginId: `app-${n}`, name: `App ${n}`, description: `Does job ${n}`, status: 'active', pluginType: 'app', icon: 'draw', ...extra });
const PDF = app('pdf', { pluginId: 'alianhub-pdf-tools', name: 'Old PDF name', description: 'Merge and split files', sidebar: { icon: 'pdf_tools', label: 'Marketplace.plugin_pdf_tools' } });

const RouterLink = { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' };
const i18n = createI18n({ legacy: false, globalInjection: true, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
config.global.plugins = [i18n];
config.global.mocks = { $t: i18n.global.t };

let store;
async function mountView(view, { list = [], roleType = MEMBER, loaded = true, loadFailed = false } = {}) {
    store = createStore({
        modules: {
            plugins: { ...plugins, state: () => ({ ...plugins.state(), list, loaded, loadFailed }) },
            settings: { namespaced: true, getters: { companyUserDetail: () => ({ roleType }) } },
            brandSettingTab: { namespaced: true, getters: { brandSettings: () => ({}) } },
        },
    });
    const wrapper = mount(view, { global: { plugins: [store], stubs: { RouterLink, CardSkeleton: true } } });
    await flushPromises();
    return wrapper;
}
const mountPage = (options) => mountView(AppsPage, options);
const names = (wrapper) => wrapper.findAll('.ap-name').map((el) => el.text());

beforeEach(() => {
    apiRequest.mockReset();
    router.push.mockReset();
    router.back.mockReset();
    shellState.pluginPins = {};
    Object.assign(route, { name: 'Apps', params: { cid: 'c1' }, fullPath: '/c1/apps' });
    window.history.replaceState(null, '');
});

describe('the Apps page', () => {
    it('lists every active standalone app by name, with its description and a link that opens it', async () => {
        const wrapper = await mountPage({ list: [app('z'), PDF, app('off', { status: 'inactive' }), app('feature', { pluginType: 'feature' })] });
        expect(names(wrapper)).toEqual(['App z', 'PDF Tools']);
        const pdf = wrapper.find('[data-test="ap-app-alianhub-pdf-tools"]');
        expect(pdf.text()).toContain('Merge and split files');
        expect(JSON.parse(pdf.attributes('data-to'))).toEqual({ name: 'PluginPage', params: { cid: 'c1', pluginId: 'alianhub-pdf-tools' } });
    });

    it('drops an app the moment it is uninstalled, down to the empty state', async () => {
        const wrapper = await mountPage({ list: [app('a'), app('b')] });
        store.commit('plugins/REMOVE_PLUGIN', 'app-a');
        await flushPromises();
        expect(names(wrapper)).toEqual(['App b']);
        store.commit('plugins/REMOVE_PLUGIN', 'app-b');
        await flushPromises();
        expect(wrapper.find('[data-test="ap-empty"]').exists()).toBe(true);
    });

    it('has a search box only for a long list, and says when nothing matches', async () => {
        const few = Array.from({ length: 6 }, (_, i) => app(i));
        expect((await mountPage({ list: few })).find('[data-test="ap-search"]').exists()).toBe(false);

        const wrapper = await mountPage({ list: [...few, PDF] });
        await wrapper.find('[data-test="ap-search"]').setValue(' SPLIT ');
        expect(names(wrapper)).toEqual(['PDF Tools']);
        await wrapper.find('[data-test="ap-search"]').setValue('nothing like it');
        expect(wrapper.find('[data-test="ap-no-match"]').text()).toContain('No apps match');
    });

    it('forgets the search once the list is short again, so no app stays hidden without a box to clear', async () => {
        const wrapper = await mountPage({ list: [...Array.from({ length: 6 }, (_, i) => app(i)), PDF] });
        await wrapper.find('[data-test="ap-search"]').setValue('split');
        store.commit('plugins/REMOVE_PLUGIN', 'app-0');
        await flushPromises();
        expect(names(wrapper)).toHaveLength(6);
    });

    it('links to the Marketplace for an owner, not for a member or a guest', async () => {
        const link = async (roleType) => (await mountPage({ list: [PDF], roleType })).find('[data-test="ap-browse"]');
        expect(JSON.parse((await link(OWNER)).attributes('data-to'))).toEqual({ name: 'Marketplace', params: { cid: 'c1' } });
        expect((await link(MEMBER)).exists()).toBe(false);
        expect((await link(GUEST)).exists()).toBe(false);
    });

    it('tells an owner how to add an app, and a member who can', async () => {
        const owner = await mountPage({ roleType: OWNER });
        expect(owner.text()).toContain(en.Marketplace.apps_empty_manager);
        await owner.find('.empty-state__btn').trigger('click');
        expect(router.push).toHaveBeenCalledWith({ name: 'Marketplace', params: { cid: 'c1' } });

        const member = await mountPage();
        expect(member.text()).toContain(en.Marketplace.apps_empty_member);
        expect(member.find('.empty-state__btn').exists()).toBe(false);
    });

    it('loads the list when opened by its address, and offers another try when that fails', async () => {
        apiRequest.mockRejectedValueOnce(new Error('offline'));
        const wrapper = await mountPage({ loaded: false });
        expect(wrapper.find('[data-test="ap-load-failed"]').exists()).toBe(true);
        apiRequest.mockResolvedValueOnce({ data: { data: [PDF] } });
        await wrapper.find('.empty-state__btn').trigger('click');
        await flushPromises();
        expect(names(wrapper)).toEqual(['PDF Tools']);
    });
});

describe('the page of an app', () => {
    const openApp = async (back) => {
        Object.assign(route, { name: 'PluginPage', params: { cid: 'c1', pluginId: 'app-a' }, fullPath: '/c1/app/app-a' });
        window.history.replaceState({ back }, '');
        return mountView(PluginPage, { list: [app('a')] });
    };

    it('goes back to Apps when it was opened from there', async () => {
        const wrapper = await openApp('/c1/apps');
        expect(wrapper.find('.pp-back').attributes('aria-label')).toBe('Back to apps');
        await wrapper.find('.pp-back').trigger('click');
        expect(router.back).toHaveBeenCalledTimes(1);
    });

    it('goes back to the Marketplace from anywhere else, as before', async () => {
        for (const back of ['/c1/marketplace', '/c1', null]) {
            const wrapper = await openApp(back);
            expect(wrapper.find('.pp-back').attributes('aria-label')).toBe('Back to marketplace');
            await wrapper.find('.pp-back').trigger('click');
            expect(router.push).toHaveBeenLastCalledWith({ name: 'Marketplace', params: { cid: 'c1' } });
        }
        expect(router.back).not.toHaveBeenCalled();
    });

    it('says Pin until the person pins it, then Pinned', async () => {
        const wrapper = await openApp('/c1/apps');
        const pin = () => wrapper.findAll('.pp-topbar-actions button').at(0);
        expect(pin().text()).toBe('Pin to sidebar');
        await pin().trigger('click');
        expect(pin().text()).toBe('Pinned');
        expect(pin().attributes('title')).toBe('Unpin from sidebar');
        expect(shellState.pluginPins).toEqual({ 'app-a': true });
    });
});
