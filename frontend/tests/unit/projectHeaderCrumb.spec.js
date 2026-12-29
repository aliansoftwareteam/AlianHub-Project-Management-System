import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createStore } from 'vuex';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn((method) => Promise.resolve({ data: method === 'get' ? { status: true, data: [] } : { status: true } })) }));
vi.mock('@/services', () => ({ apiRequest, apiRequestWithoutCompnay: vi.fn() }));
vi.mock('@/store/index', () => ({ default: { getters: { 'settings/companyUserDetail': {}, 'settings/rules': {}, 'settings/projectRules': {} } } }));
vi.mock('@/locales/main', () => ({ i18n: { global: { t: (key) => key } } }));
vi.mock('@/utils/storageQueryBuild', () => ({ storageQueryBuilder: vi.fn() }));
vi.mock('@/composable/commonFunction', () => ({ isBundledPriorityImage: vi.fn() }));

import * as env from '@/config/env';
import { calendarDaysLeft } from '@/components/molecules/SprintScrum/sprintDates';
import ProjectHeader from '@/views/Projects/components/ProjectHeader.vue';
import { resetFavourites, isFavourite } from '@/composable/favourites';
import { projectTreePanelState } from '@/views/Projects/components/projectTreePanelState';

const blank = { render: () => null };
const project = { _id: 'p1', ProjectName: 'Alpha', ProjectCode: 'AL' };

const open = async (sprint, folders) => {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/:cid/project/:id/p', name: 'Project', component: blank },
            { path: '/:cid/project/:id/f/:folderId', name: 'ProjectFolder', component: blank },
            { path: '/:cid/project/:id/fs/:folderId/:sprintId', name: 'ProjectFolderSprint', component: blank },
            { path: '/:cid/project/:id/s/:sprintId', name: 'ProjectSprint', component: blank }
        ]
    });
    await router.push({ name: 'Project', params: { cid: 'company-1', id: 'p1' } });
    await router.isReady();
    const wrapper = mount(ProjectHeader, { props: { project, projects: [project], sprint, ...(folders ? { folders } : {}) }, global: { plugins: [router, createStore({ getters: { 'projectData/sprints': () => ({}), 'projectData/folders': () => ({}) } })] } });
    await flushPromises();
    return { wrapper, router };
};

beforeEach(() => {
    resetFavourites();
    apiRequest.mockClear();
});

describe('the project header location', () => {
    it('links the sprint crumb to the sprint', async () => {
        const { wrapper, router } = await open({ id: 's1', name: 'Sprint 1' });
        const crumb = wrapper.find('.ph2__crumb a[href]');
        expect(crumb.exists()).toBe(true);
        expect(crumb.text()).toBe('Sprint 1');
        expect(crumb.attributes('href')).toBe(router.resolve({ name: 'ProjectSprint', params: { cid: 'company-1', id: 'p1', sprintId: 's1' } }).href);
    });

    it('links a sprint inside a folder through its folder', async () => {
        const { wrapper, router } = await open({ id: 's2', name: 'Sprint 2', folderId: 'f1' });
        expect(wrapper.find('.ph2__crumb a[href]').attributes('href')).toBe(router.resolve({ name: 'ProjectFolderSprint', params: { cid: 'company-1', id: 'p1', folderId: 'f1', sprintId: 's2' } }).href);
    });

    it('names the folder and the subfolder before the sprint, each linked to its own page', async () => {
        const trail = [{ id: 'f1', name: 'Design' }, { id: 'f2', name: 'Icons' }];
        const { wrapper, router } = await open({ id: 's2', name: 'Sprint 2', folderId: 'f2' }, trail);
        const folderLink = (folderId) => router.resolve({ name: 'ProjectFolder', params: { cid: 'company-1', id: 'p1', folderId } }).href;

        const crumbs = wrapper.findAll('.ph2__folder-crumb a[href]');
        expect(crumbs.map((crumb) => crumb.text())).toEqual(['Design', 'Icons']);
        expect(crumbs.map((crumb) => crumb.attributes('href'))).toEqual([folderLink('f1'), folderLink('f2')]);
        expect(wrapper.find('.ph2__crumb a[href]').text()).toBe('Sprint 2');
        expect(wrapper.find('.ph2__bar').text()).toMatch(/›\s*Design\s*›\s*Icons\s*›\s*Sprint 2/);
    });

    it('names the folders on a folder page that shows no single sprint', async () => {
        const { wrapper } = await open(null, [{ id: 'f1', name: 'Design' }, { id: 'f2', name: 'Icons' }]);
        expect(wrapper.findAll('.ph2__folder-crumb').map((crumb) => crumb.find('a').text())).toEqual(['Design', 'Icons']);
        expect(wrapper.find('.ph2__crumb').exists()).toBe(false);
    });

    it('shows no folder crumb outside a folder', async () => {
        const { wrapper } = await open({ id: 's1', name: 'Sprint 1' });
        expect(wrapper.find('.ph2__folder-crumb').exists()).toBe(false);
    });

    it('stars the sprint in view from its crumb', async () => {
        const { wrapper } = await open({ id: 's1', name: 'Sprint 1' });
        await wrapper.find('.ph2__crumb button').trigger('click');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('put', env.USER_FAVOURITES, { type: 'sprint', id: 's1', favourite: true });
        expect(isFavourite('sprint', 's1')).toBe(true);
    });

    it('stars the project from the one store when no title slot replaces it', async () => {
        const { wrapper } = await open(null);
        await wrapper.find('.ph2__star').trigger('click');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('put', env.USER_FAVOURITES, { type: 'project', id: 'p1', favourite: true });
    });

    it('has a button that shows or hides the project tree', async () => {
        const { wrapper } = await open(null);
        const toggle = wrapper.find('button[aria-controls="project-tree-panel"]');
        expect(toggle.exists()).toBe(true);
        const before = toggle.attributes('aria-expanded');
        await toggle.trigger('click');
        expect(toggle.attributes('aria-expanded')).not.toBe(before);
        projectTreePanelState.collapsed = false;
        projectTreePanelState.open = false;
    });
});

describe('the days of a sprint in the header', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 24, 11, 0)); });
    afterEach(() => { vi.useRealTimers(); });
    const range = async (state, end) => (await open({ id: 's1', name: 'Sprint 1', isScrum: true, state, startDate: new Date(2026, 11, 18), endDate: end })).wrapper.find('.ph2__range').text();
    const upTo = (day) => new Date(2026, 11, day, 23, 59, 59, 999);

    it('counts calendar days, as the sprint chip does', () => {
        expect([upTo(30), upTo(24), upTo(22)].map((end) => calendarDaysLeft(end))).toEqual([6, 0, -2]);
    });

    it.each([['active', 30, 'Projects.days_left_short'], ['active', 24, 'SCRUM.LAST_DAY'], ['active', 22, 'SCRUM.DAYS_OVER']])('names them for a sprint that is %s and ends on the %i', async (state, day, words) => {
        expect(await range(state, upTo(day))).toBe(`DEC 18 – ${day} · ${words}`);
    });

    it.each(['closed', 'planned'])('leaves them out for a %s sprint', async (state) => {
        expect(await range(state, upTo(30))).toBe('DEC 18 – 30');
    });
});
