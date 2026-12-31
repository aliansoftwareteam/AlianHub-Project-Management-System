/* Task 144: installed Marketplace apps share one Apps item on the rail. An app has a place of its own only
   while the person has pinned it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createStore } from 'vuex';
import { defineComponent, nextTick, ref } from 'vue';

const { current, hidden } = vi.hoisted(() => ({ current: { name: 'Home', path: '/c1', fullPath: '/c1', params: {} }, hidden: { routes: [] } }));
vi.mock('@/services', () => ({ apiRequest: vi.fn(), apiRequestWithoutCompnay: vi.fn(() => Promise.resolve({ data: { status: true } })), apiRequestWithoutSecure: vi.fn(), useAuth: () => ({ logOut: vi.fn() }) }));
vi.mock('vue-router', async (importOriginal) => ({
    ...(await importOriginal()),
    useRoute: () => current,
    useRouter: () => ({ hasRoute: (name) => !hidden.routes.includes(name) })
}));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({ checkPermission: () => null }),
    useGetterFunctions: () => ({ getUser: () => ({ Employee_Name: 'Pat', Employee_Email: 'pat@example.test' }) })
}));

import marketplaceRoutes from '@/router/marketplace';
import plugins from '@/store/Plugins';
import { useNavItems } from '@/components/organisms/Shell/navItems';
import { isPluginPinned, shellState, togglePluginPin } from '@/components/organisms/Shell/shellState';
import MobileTabBar from '@/components/organisms/Shell/MobileTabBar.vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';

const PDF = { pluginId: 'alianhub-pdf-tools', name: 'PDF Tools', status: 'active', pluginType: 'app', icon: 'file_pdf', sidebar: { icon: 'pdf_tools', label: 'Marketplace.plugin_pdf_tools' } };
const PLAIN = { pluginId: 'acme-plain', name: 'Acme Plain', status: 'active', pluginType: 'app', icon: 'draw' };
const FEATURE = { pluginId: 'acme-feature', name: 'Acme Feature', status: 'active', pluginType: 'feature', sidebar: { icon: 'star', label: 'Acme Feature' } };

let store;
const newStore = (list, roleType) => createStore({
    modules: {
        plugins: { ...plugins, state: () => ({ ...plugins.state(), list, loaded: true }) },
        settings: { namespaced: true, getters: { rules: () => ({ project: {} }), companyUserDetail: () => ({ roleType }) } },
        users: { namespaced: true, getters: { myCounts: () => ({ data: {} }), users: () => [] } },
        brandSettingTab: { namespaced: true, getters: { brandSettings: () => ({}) } }
    }
});
const Harness = defineComponent({ setup: () => useNavItems(ref('c1')), render: () => null });
const mounted = [];
const mountNav = (list = [PDF, PLAIN], { roleType = 3 } = {}) => {
    store = newStore(list, roleType);
    const wrapper = mount(Harness, { global: { plugins: [store] } });
    mounted.push(wrapper);
    return wrapper.vm;
};
const keys = (items) => items.map((item) => item.key);
const appKeys = (nav) => keys(nav.rail).filter((key) => key.startsWith('app'));
const moreKeys = (nav) => nav.more.flatMap((group) => keys(group.items));
const lit = (nav) => keys(nav.rail.filter(nav.isActive));
const at = (name, params = {}) => Object.assign(current, { name, params, path: `/c1/${name}`, fullPath: `/c1/${name}/${params.pluginId || ''}` });
const openApp = (pluginId) => at('PluginPage', { pluginId });
const use = (mode, pinned = []) => { shellState.nav = { pinned, mode }; };

beforeEach(() => {
    localStorage.clear();
    hidden.routes = [];
    shellState.pluginPins = {};
    use('full');
    at('Home');
});
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

describe('the Apps item', () => {
    it('is absent while no standalone app is installed and active', () => {
        expect(appKeys(mountNav([]))).toEqual([]);
        expect(appKeys(mountNav([FEATURE, { ...PDF, status: 'inactive' }]))).toEqual([]);
    });

    it('is one item at the end of the rail, however many apps there are', () => {
        const nav = mountNav();
        expect(appKeys(nav)).toEqual(['apps']);
        expect(keys(nav.rail).at(-1)).toBe('apps');
        expect(nav.rail.at(-1)).toMatchObject({ label: 'Marketplace.apps', to: { name: 'Apps', params: { cid: 'c1' } } });
    });

    it('is there for a guest, who may open the same apps', () => {
        expect(appKeys(mountNav([PDF], { roleType: 0 }))).toEqual(['apps']);
    });

    it('needs its page', () => {
        hidden.routes = ['Apps'];
        expect(appKeys(mountNav())).toEqual([]);
        expect(marketplaceRoutes.find((entry) => entry.name === 'Apps')).toMatchObject({ path: '/:cid/apps', meta: { requiresAuth: true } });
    });

    it('goes as soon as the last app is uninstalled or switched off', async () => {
        const nav = mountNav();
        store.commit('plugins/REMOVE_PLUGIN', PLAIN.pluginId);
        await nextTick();
        expect(appKeys(nav)).toEqual(['apps']);
        store.commit('plugins/UPSERT_PLUGIN', { ...PDF, status: 'inactive' });
        await nextTick();
        expect(appKeys(nav)).toEqual([]);
        store.commit('plugins/UPSERT_PLUGIN', PDF);
        await nextTick();
        expect(appKeys(nav)).toEqual(['apps']);
    });

    it('has an icon the shell draws', () => {
        const drawn = (name) => mount(ShellIcon, { props: { name } }).html();
        expect(drawn(mountNav().rail.at(-1).icon)).not.toBe(drawn('no-such-icon'));
    });
});

describe('what lights up', () => {
    it('is Apps on its page and on an app without a place of its own', () => {
        const nav = mountNav();
        expect(lit(nav)).toEqual(['home']);
        at('Apps');
        expect(lit(mountNav())).toEqual(['apps']);
        openApp(PLAIN.pluginId);
        expect(lit(mountNav())).toEqual(['apps']);
    });

    it('is the app itself while it is pinned', () => {
        shellState.pluginPins = { [PDF.pluginId]: true };
        openApp(PDF.pluginId);
        expect(lit(mountNav())).toEqual([`app-${PDF.pluginId}`]);
    });

    it('is More, not Apps, for a feature plugin', () => {
        openApp(FEATURE.pluginId);
        const nav = mountNav([PDF, FEATURE]);
        expect(lit(nav)).toEqual([]);
        expect(nav.moreActive).toBe(true);
    });
});

describe('pins', () => {
    it('count only when the person asked for them', () => {
        shellState.pluginPins = { asked: true, removed: false };
        expect(['asked', 'removed', 'untouched'].filter(isPluginPinned)).toEqual(['asked']);
    });

    it('give an app a place after Apps, and take it back', async () => {
        const nav = mountNav();
        togglePluginPin(PLAIN.pluginId);
        await nextTick();
        expect(appKeys(nav)).toEqual(['apps', `app-${PLAIN.pluginId}`]);
        expect(nav.rail.at(-1)).toMatchObject({ label: 'Acme Plain', icon: 'drawIcon', to: { name: 'PluginPage', params: { pluginId: PLAIN.pluginId } } });
        expect(JSON.parse(localStorage.getItem('ah.pluginPins'))).toEqual({ [PLAIN.pluginId]: true });

        togglePluginPin(PLAIN.pluginId);
        await nextTick();
        expect(appKeys(nav)).toEqual(['apps']);
    });

    it('of an app that is no longer installed show nothing', () => {
        shellState.pluginPins = { gone: true };
        expect(appKeys(mountNav())).toEqual(['apps']);
    });
});

describe('the More menu', () => {
    it('does not repeat the apps, and names feature plugins apart from them', () => {
        shellState.pluginPins = { [PDF.pluginId]: true };
        const nav = mountNav([PDF, PLAIN, FEATURE]);
        expect(moreKeys(nav).filter((key) => key.startsWith('app'))).toEqual([]);
        expect(nav.more.find((group) => keys(group.items).includes(`plugin-${FEATURE.pluginId}`)).label).toBe('Marketplace.feature_plugins');
        expect(moreKeys(nav)).toContain('marketplace');
    });
});

describe('Simple mode', () => {
    it('keeps Apps in More until the person opens it or an app', async () => {
        use('simple');
        const nav = mountNav();
        expect(appKeys(nav)).toEqual([]);
        expect(keys(nav.more[0].items).filter((key) => key.startsWith('app'))).toEqual(['apps']);

        openApp(PLAIN.pluginId);
        const opened = mountNav();
        await nextTick();
        expect(shellState.nav.pinned).toEqual(['apps']);
        expect(appKeys(opened)).toEqual(['apps']);
        expect(moreKeys(opened)).not.toContain('apps');
    });

    it('shows a pinned app at once, and does not bring Apps along when that app is opened', async () => {
        use('simple');
        shellState.pluginPins = { [PDF.pluginId]: true };
        openApp(PDF.pluginId);
        const nav = mountNav();
        await nextTick();
        expect(appKeys(nav)).toEqual([`app-${PDF.pluginId}`]);
        expect(shellState.nav.pinned).toEqual([]);
        expect(keys(nav.more[0].items)).toContain('apps');
    });

    it('shows Apps to a person whose rail had kept an app before Apps existed', () => {
        use('simple', [`app-${PDF.pluginId}`]);
        expect(appKeys(mountNav())).toEqual(['apps']);
        expect(appKeys(mountNav([]))).toEqual([]);
    });
});

describe('the phone', () => {
    const openSheet = async (mode) => {
        use(mode);
        const wrapper = mount(MobileTabBar, {
            global: {
                plugins: [newStore([PDF, PLAIN], 3)],
                provide: { $companyId: ref('c1'), $userId: ref('u1') },
                stubs: { RouterLink: RouterLinkStub, ShellIcon: true, UserProfile: true, teleport: true }
            }
        });
        mounted.push(wrapper);
        await wrapper.find('[data-test="tab-more"]').trigger('click');
        await flushPromises();
        return wrapper;
    };
    const named = (wrapper, selector) => wrapper.findAll(selector).map((el) => el.text().trim()).filter((text) => text === 'Marketplace.apps');

    it('lists Apps once in the More sheet, as a tile in Full and under More places in Simple', async () => {
        const full = await openSheet('full');
        expect(named(full, '.ah-sheet__cell')).toHaveLength(1);
        expect(named(full, '.ah-pop__item, .ah-pop__label')).toHaveLength(0);
        const simple = await openSheet('simple');
        expect(named(simple, '.ah-sheet__cell')).toHaveLength(0);
        expect(named(simple, '.ah-pop__item')).toHaveLength(1);
    });
});
