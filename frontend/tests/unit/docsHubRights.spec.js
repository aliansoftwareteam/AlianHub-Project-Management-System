import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const { api, rights } = vi.hoisted(() => ({ api: { apiRequest: vi.fn() }, rights: { loadRules: vi.fn() } }));
const PROJECTS = [{ _id: 'reads', ProjectName: 'Policies', isGlobalPermission: false }, { _id: 'writes', ProjectName: 'Launch', isGlobalPermission: false }];
vi.mock('@/services', () => api);
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { cid: 'c1' } }), useRouter: () => ({ push: vi.fn() }) }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: { 'projectData/allProjects': { data: PROJECTS } }, dispatch: vi.fn(() => Promise.resolve()) }) }));
vi.mock('@/composable', () => ({ useGetterFunctions: () => ({ getUser: () => ({ ghostUser: true }) }) }));
/* A person who reads in the workspace and in one project, and writes in the other. */
vi.mock('@/components/molecules/Pages/useDocRights', async () => {
    const { computed, toValue } = await import('vue');
    const writesDocsIn = (project) => project?._id === 'writes';
    return { useDocRights: (project) => ({ writesDocs: computed(() => writesDocsIn(toValue(project))), writesDocsIn, loadRules: rights.loadRules }) };
});

import PagesSpace from '@/views/Pages/PagesSpace.vue';

const docIn = (ProjectID, title, more) => ({ _id: `${title}-id`, title, ProjectID, updatedAt: '2026-01-01T00:00:00Z', ...more });
const inEach = (more) => [docIn('reads', 'In Policies', more), docIn('writes', 'In Launch', more), docIn('', 'In no project', more)];

let wrapper;
const openHub = async (view, { docs = [], trash = [] }) => {
    api.apiRequest.mockImplementation(async (_, url) => ({ data: { status: true, data: url.endsWith('scope=trash') ? trash : docs } }));
    wrapper = mount(PagesSpace, { global: { stubs: { ShellIcon: true } } });
    await flushPromises();
    await wrapper.find('select.hub__view-select').setValue(view);
    await flushPromises();
};
const rowsWith = (row, action) => wrapper.findAll(row).filter((one) => one.findAll('button').some((button) => button.text() === action)).map((one) => /In (Policies|Launch|no project)/.exec(one.text())[0]);

beforeEach(() => rights.loadRules.mockResolvedValue());
afterEach(() => { wrapper?.unmount(); vi.clearAllMocks(); });

describe('the Docs hub, for a person who writes in one project only', () => {
    it('offers Restore for the docs of that project', async () => {
        await openHub('trash', { trash: inEach() });
        expect(wrapper.findAll('.hub__row-title')).toHaveLength(3);
        expect(rowsWith('.hub__row', 'Docs.restore')).toEqual(['In Launch']);
    });

    it('offers Approve for the drafts of that project', async () => {
        await openHub('agents', { docs: inEach({ createdByAgent: true, agentStatus: 'draft' }) });
        expect(rowsWith('.hub__row--agent', 'Docs.review')).toHaveLength(3);
        expect(rowsWith('.hub__row--agent', 'Docs.approve')).toEqual(['In Launch']);
    });

    it('offers Mark reviewed for the wiki pages of that project', async () => {
        await openHub('wiki', { docs: inEach({ isWiki: true, reviewState: 'due' }) });
        expect(rowsWith('.hub__wiki-row', 'Docs.mark_reviewed')).toEqual(['In Launch']);
    });

    it('reads the rules of every project on the list, once the docs are here', async () => {
        await openHub('recent', { docs: [...inEach(), docIn('writes', 'Another')] });
        expect(rights.loadRules).toHaveBeenLastCalledWith(PROJECTS);
    });
});
