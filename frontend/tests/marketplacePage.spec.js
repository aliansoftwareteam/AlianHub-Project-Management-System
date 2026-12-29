import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';

const apiRequest = vi.fn();
const route = reactive({ name: 'Marketplace', params: { cid: 'c1' }, query: {} });
const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() };
const installed = reactive({ list: [] });

vi.mock('@/services', () => ({ apiRequest: (...args) => apiRequest(...args) }));
vi.mock('@/composable', () => ({ useGetterFunctions: () => ({ getUser: () => ({}) }) }));
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }));
vi.mock('vuex', () => ({
    useStore: () => ({
        getters: {
            'plugins/allPlugins': installed.list,
            'plugins/updateFor': () => null,
            'plugins/pluginById': (id) => installed.list.find((p) => p.pluginId === id) || null,
            'plugins/loaded': true,
            'plugins/loadFailed': false,
            'settings/companyUserDetail': { roleType: 1 },
        },
        dispatch: vi.fn(),
        commit: vi.fn(),
    }),
}));

const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const catalog = [
    { pluginId: 'pdf', name: 'PDF Tools', description: 'Merge PDFs', author: 'Alian', tags: ['pdf'], category: 'tools', featured: true, installCount: 2, latestVersion: '1.0.0', releasedAt: day(100), screenshots: [{ url: '/shots/pdf-1.jpg', caption: 'Every tool' }] },
    { pluginId: 'img', name: 'Image Tools', description: 'Resize photos', author: 'Alian', tags: ['photo'], category: 'tools', featured: false, installCount: 7, latestVersion: '1.0.0', releasedAt: day(3) },
    { pluginId: 'git', name: 'Git Sync', description: 'Commits on tasks', author: 'Octo Labs', tags: ['git'], category: 'development', featured: false, installCount: 1, latestVersion: '1.0.0', releasedAt: day(200) },
];

const RouterLink = { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' };
const stubs = { RouterLink, 'router-link': RouterLink, ShellIcon: true, CardSkeleton: true, EmptyState: { props: ['title'], template: '<div class="empty">{{ title }}</div>' } };

async function mountPage() {
    const MarketplacePage = (await import('@/views/Marketplace/MarketplacePage.vue')).default;
    const wrapper = mount(MarketplacePage, { global: { stubs } });
    await flushPromises();
    return wrapper;
}

const cardNames = (el) => el.findAll('.mp-card-name').map((n) => n.text());

beforeEach(() => {
    apiRequest.mockReset();
    apiRequest.mockResolvedValue({ data: { data: catalog } });
    Object.assign(route, { name: 'Marketplace', params: { cid: 'c1' }, query: {} });
    router.push.mockReset();
    router.replace.mockReset();
    installed.list = [];
});

describe('Marketplace categories', () => {
    it('lists the categories that have apps, with their counts, each linking to its page', async () => {
        const wrapper = await mountPage();
        const rail = wrapper.find('[data-test="mp-rail"]');
        expect(rail.find('[data-test="mp-cat-all"]').text()).toContain('3');
        expect(rail.find('[data-test="mp-cat-tools"]').text()).toContain('2');
        expect(rail.find('[data-test="mp-cat-development"]').text()).toContain('1');
        expect(rail.find('[data-test="mp-cat-design"]').exists()).toBe(false);
        expect(JSON.parse(rail.find('[data-test="mp-cat-tools"]').attributes('data-to'))).toMatchObject({ name: 'MarketplaceCategory', params: { cid: 'c1', category: 'tools' } });
    });

    it('shows a category page with its name, description and only its apps', async () => {
        Object.assign(route, { name: 'MarketplaceCategory', params: { cid: 'c1', category: 'tools' } });
        const wrapper = await mountPage();
        expect(wrapper.find('[data-test="mp-cat-header"]').text()).toContain('Marketplace.cat_tools_desc');
        expect(wrapper.find('[data-test="mp-section-featured"]').exists()).toBe(false);
        expect(cardNames(wrapper.find('[data-test="mp-section-all"]'))).toEqual(['PDF Tools', 'Image Tools']);
    });

    it('sends an unknown category back to the Marketplace home', async () => {
        Object.assign(route, { name: 'MarketplaceCategory', params: { cid: 'c1', category: 'nope' } });
        await mountPage();
        expect(router.replace).toHaveBeenCalledWith(expect.objectContaining({ name: 'Marketplace' }));
    });
});

describe('Marketplace home sections', () => {
    it('shows Featured and New rows when each is only part of the catalogue', async () => {
        const wrapper = await mountPage();
        expect(cardNames(wrapper.find('[data-test="mp-section-featured"]'))).toEqual(['PDF Tools']);
        expect(cardNames(wrapper.find('[data-test="mp-section-new"]'))).toEqual(['Image Tools']);
        expect(cardNames(wrapper.find('[data-test="mp-section-all"]'))).toEqual(['PDF Tools', 'Git Sync', 'Image Tools']);
    });

    it('drops a row that would repeat every app', async () => {
        apiRequest.mockResolvedValue({ data: { data: catalog.map((p) => ({ ...p, featured: true })) } });
        const wrapper = await mountPage();
        expect(wrapper.find('[data-test="mp-section-featured"]').exists()).toBe(false);
    });

    it('puts the first screenshot on the card and marks a new app', async () => {
        const wrapper = await mountPage();
        const all = wrapper.find('[data-test="mp-section-all"]');
        expect(all.find('[data-test="mp-card-shot"]').attributes()).toMatchObject({ src: '/shots/pdf-1.jpg', alt: 'Every tool', loading: 'lazy', referrerpolicy: 'no-referrer' });
        expect(all.findAll('[data-test="mp-new-badge"]')).toHaveLength(1);
    });
});

describe('Marketplace search and sort', () => {
    it('finds apps by tag or author, hides the rows, and keeps the search in the address', async () => {
        const wrapper = await mountPage();
        await wrapper.find('input.mp-search').setValue('octo');
        expect(cardNames(wrapper)).toEqual(['Git Sync']);
        expect(wrapper.find('[data-test="mp-section-featured"]').exists()).toBe(false);
        expect(router.replace).toHaveBeenLastCalledWith({ query: { q: 'octo' } });
        await wrapper.find('input.mp-search').setValue('photo');
        expect(cardNames(wrapper)).toEqual(['Image Tools']);
    });

    it('sorts every app by the chosen order', async () => {
        const wrapper = await mountPage();
        await wrapper.find('[data-test="mp-sort"]').setValue('installs');
        expect(cardNames(wrapper.find('[data-test="mp-section-all"]'))).toEqual(['Image Tools', 'PDF Tools', 'Git Sync']);
        expect(router.replace).toHaveBeenLastCalledWith({ query: { sort: 'installs' } });
        await wrapper.find('[data-test="mp-sort"]').setValue('newest');
        expect(cardNames(wrapper.find('[data-test="mp-section-all"]'))).toEqual(['Image Tools', 'PDF Tools', 'Git Sync']);
    });

    it('starts from the search and sort in the address', async () => {
        route.query = { q: 'tools', sort: 'name' };
        const wrapper = await mountPage();
        expect(wrapper.find('input.mp-search').element.value).toBe('tools');
        expect(cardNames(wrapper)).toEqual(['Image Tools', 'PDF Tools']);
    });
});

describe('ratings and the store on the Marketplace', () => {
    it('shows a rated app\'s stars, sorts by rating, and counts installs everywhere', async () => {
        apiRequest.mockResolvedValue({ data: { data: catalog.map((p) => (p.pluginId === 'git' ? { ...p, rating: { average: 4.8, count: 30 }, storeInstalls: 55 } : p)) } });
        const wrapper = await mountPage();
        const all = wrapper.find('[data-test="mp-section-all"]');
        expect(all.findAll('[data-test="rating-stars"]')).toHaveLength(1);
        await wrapper.find('[data-test="mp-sort"]').setValue('rating');
        expect(cardNames(wrapper.find('[data-test="mp-section-all"]'))[0]).toBe('Git Sync');
    });

    it('links to the developer portal only when the store gives an address', async () => {
        expect((await mountPage()).find('[data-test="mp-build"]').exists()).toBe(false);
        const withStore = (developerUrl) => apiRequest.mockImplementation(async (_m, url) => ({ data: { data: url.endsWith('/registry/store') ? { enabled: true, developerUrl } : catalog } }));
        withStore('https://account.alianhub.com/developer');
        expect((await mountPage()).find('[data-test="mp-build"]').attributes()).toMatchObject({ href: 'https://account.alianhub.com/developer', rel: 'noopener noreferrer' });
        withStore('javascript:alert(1)');
        expect((await mountPage()).find('[data-test="mp-build"]').exists()).toBe(false);
    });
});

describe('the app page', () => {
    const changelog = Array.from({ length: 7 }, (_, i) => ({ version: `1.${6 - i}.0`, date: '', changes: `Change ${6 - i}` }));
    const detail = { ...catalog[0], tags: ['pdf', 'merge'], changelog, screenshots: [{ url: '/s/1.jpg', caption: 'One' }, { url: '/s/2.jpg', caption: 'Two' }, { url: '/s/3.jpg' }] };

    async function mountDetail(plugin = detail) {
        Object.assign(route, { name: 'PluginDetail', params: { cid: 'c1', pluginId: plugin.pluginId } });
        apiRequest.mockResolvedValue({ data: { data: plugin } });
        const PluginDetail = (await import('@/views/Marketplace/PluginDetail.vue')).default;
        const wrapper = mount(PluginDetail, { global: { stubs } });
        await flushPromises();
        return wrapper;
    }

    it('shows the screenshots as a slideshow with buttons, thumbnails and arrow keys', async () => {
        const wrapper = await mountDetail();
        const image = () => wrapper.find('[data-test="pss-image"]').attributes('src');
        expect(image()).toBe('/s/1.jpg');
        expect(wrapper.find('[data-test="pss-caption"]').text()).toBe('One');
        await wrapper.find('[data-test="pss-next"]').trigger('click');
        expect(image()).toBe('/s/2.jpg');
        await wrapper.find('[data-test="pss-prev"]').trigger('click');
        await wrapper.find('[data-test="pss-prev"]').trigger('click');
        expect(image()).toBe('/s/3.jpg');
        expect(wrapper.find('[data-test="pss-image"]').attributes('alt')).toBe('Marketplace.screenshot_alt');
        await wrapper.findAll('[data-test="pss-thumb"]')[1].trigger('click');
        expect(image()).toBe('/s/2.jpg');
        await wrapper.find('[data-test="plugin-screenshots"]').trigger('keydown', { key: 'ArrowRight' });
        expect(image()).toBe('/s/3.jpg');
    });

    it('has no slideshow without screenshots, and no arrows for a single one', async () => {
        expect((await mountDetail({ ...detail, screenshots: [] })).find('[data-test="plugin-screenshots"]').exists()).toBe(false);
        const single = await mountDetail({ ...detail, screenshots: [{ url: '/s/1.jpg' }] });
        expect(single.find('[data-test="pss-next"]').exists()).toBe(false);
        expect(single.find('[data-test="pss-thumb"]').exists()).toBe(false);
    });

    it("lists What's New, five versions first, then all of them", async () => {
        const wrapper = await mountDetail();
        const versions = () => wrapper.find('[data-test="pd-whats-new"]').findAll('.pcl__version').map((v) => v.text());
        expect(versions()).toEqual(['v1.6.0', 'v1.5.0', 'v1.4.0', 'v1.3.0', 'v1.2.0']);
        await wrapper.find('[data-test="pd-whats-new-toggle"]').trigger('click');
        expect(versions()).toHaveLength(7);
    });

    it('links the developer\'s https site and shows the rating', async () => {
        const wrapper = await mountDetail({ ...detail, developer: { name: 'Alian', website: 'https://alian.example' }, rating: { average: 4, count: 3 } });
        expect(wrapper.find('[data-test="pd-author"] a').attributes('href')).toBe('https://alian.example');
        await wrapper.find('[data-test="pd-rating"]').trigger('click');
        expect(router.replace).toHaveBeenCalledWith({ query: { tab: 'reviews' } });
        const plain = await mountDetail({ ...detail, developer: { name: 'Alian', website: 'javascript:alert(1)' } });
        expect(plain.find('[data-test="pd-author"] a').exists()).toBe(false);
    });

    it('cannot be installed once the Marketplace no longer offers it', async () => {
        const wrapper = await mountDetail({ ...detail, offered: false });
        expect(wrapper.find('[data-test="pd-not-offered"]').text()).toBe('Marketplace.not_offered');
        expect(wrapper.find('.pd-hero-actions').text()).not.toContain('Marketplace.install');
    });

    it('says why a blocked app stopped, and offers to remove it but not to start it', async () => {
        installed.list = [{ pluginId: 'pdf', name: 'PDF Tools', status: 'blocked', blockedReason: 'It leaks data', version: '1.0.0' }];
        const wrapper = await mountDetail();
        expect(wrapper.find('[data-test="pd-blocked"]').exists()).toBe(true);
        expect(wrapper.text()).toContain('Marketplace.status_blocked');
        expect(wrapper.text()).not.toContain('Marketplace.activate');
        expect(wrapper.find('.pd-hero-actions').text()).toContain('Marketplace.uninstall');
    });

    it('offers the app again on an open page once its block is lifted', async () => {
        const row = { pluginId: 'pdf', name: 'PDF Tools', version: '1.0.0' };
        installed.list = [{ ...row, status: 'blocked', blockedReason: 'It leaks data' }];
        const wrapper = await mountDetail({ ...detail, offered: false });
        apiRequest.mockResolvedValue({ data: { data: { ...detail, offered: true } } });
        installed.list = [{ ...row, status: 'active' }];
        await flushPromises();
        expect(wrapper.find('[data-test="pd-blocked"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="pd-not-offered"]').exists()).toBe(false);
    });

    it('links each tag to a Marketplace search for it', async () => {
        const wrapper = await mountDetail();
        const links = wrapper.find('[data-test="pd-tags"]').findAll('a');
        expect(links.map((a) => a.text())).toEqual(['pdf', 'merge']);
        expect(JSON.parse(links[1].attributes('data-to'))).toEqual({ name: 'Marketplace', params: { cid: 'c1' }, query: { q: 'merge' } });
    });
});
