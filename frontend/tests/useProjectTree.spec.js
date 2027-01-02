import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { defineComponent, ref, watch } from 'vue';

const { push, projects, routeParams, routeQuery, toast, setSprints, setFolders } = await vi.hoisted(async () => ({
    push: vi.fn(),
    projects: (await import('vue')).ref([]),
    routeParams: { id: '' },
    routeQuery: { tab: 'ProjectListView' },
    toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
    setSprints: vi.fn(() => Promise.resolve([])),
    setFolders: vi.fn(() => Promise.resolve([]))
}));

vi.mock('vue-router', () => ({
    useRouter: () => ({ push }),
    useRoute: () => ({ params: routeParams, query: routeQuery })
}));
vi.mock('vue-toast-notification', () => ({ useToast: () => toast }));
vi.mock('@/views/Projects/helper', () => ({ useProjectsHelper: () => ({ projects }) }));
vi.mock('@/services', () => ({ apiRequest: vi.fn(), apiRequestWithoutCompnay: vi.fn() }));
vi.mock('@/composable/index.js', () => ({ useCustomComposable: () => ({ checkPermission: () => 0 }) }));

import { apiRequest } from '@/services';
import projectDataModule from '@/store/ProjectData/index';
import { useProjectTree } from '@/views/Projects/composables/useProjectTree';

const alpha = { _id: 'p1', ProjectName: 'Alpha', isGlobalPermission: true, ProjectRequiredComponent: [{ keyName: 'KanbanView', setAsDefault: true }, { keyName: 'ProjectListView' }] };
const beta = { _id: 'p2', ProjectName: 'Beta', isGlobalPermission: true, ProjectRequiredComponent: [{ keyName: 'ProjectListView' }] };

function mountTree() {
    const commits = [];
    const store = createStore({
        getters: {
            'projectData/sprints': () => ({}),
            'projectData/folders': () => ({}),
            'projectData/projects': () => ({ data: projects.value }),
            'settings/companyUserDetail': () => ({ roleType: 1 })
        },
        mutations: {
            'projectData/mutateCurrentProjectDetails': (state, payload) => commits.push(payload._id),
            'projectData/mutateProjects': () => {}
        },
        actions: {
            'projectData/setSprints': (context, payload) => setSprints(payload),
            'projectData/setFolders': (context, payload) => setFolders(payload)
        }
    });
    const projectData = ref({});
    const Host = defineComponent({ setup() { return useProjectTree(projectData); }, render: () => null });
    const wrapper = mount(Host, { global: { plugins: [store] } });
    mounted.push(wrapper);
    return { wrapper, projectData, commits };
}

const mounted = [];
afterEach(() => {
    while (mounted.length) mounted.pop().unmount();
    delete routeParams.folderId;
});

describe('useProjectTree', () => {
    it('opens the project the URL names and commits it as current', () => {
        projects.value = [alpha, beta];
        routeParams.id = 'p2';
        const { projectData, commits } = mountTree();
        expect(projectData.value._id).toBe('p2');
        expect(commits).toEqual(['p2']);
        expect(push).not.toHaveBeenCalled();
    });

    it('falls back to the first project, says so, and rewrites the route with that project default tab', () => {
        projects.value = [alpha, beta];
        routeParams.id = 'missing';
        const { projectData } = mountTree();
        expect(toast.info).toHaveBeenCalledTimes(1);
        expect(projectData.value._id).toBe('p1');
        expect(push).toHaveBeenCalledWith({ name: 'Project', params: { cid: 'company-1', id: 'p1' }, query: { tab: 'ProjectListView' } });
    });

    it('tells a member a private project link is unavailable without confirming it exists (U5-27)', () => {
        projects.value = [alpha, beta];
        routeParams.id = 'owner-only';
        const { projectData } = mountTree();
        expect(toast.info).toHaveBeenCalledWith("This project isn't available to you.", { position: 'top-right' });
        expect(projectData.value._id).toBe('p1');
        expect(push).toHaveBeenCalledWith({ name: 'Project', params: { cid: 'company-1', id: 'p1' }, query: { tab: 'ProjectListView' } });
    });

    it('toasts and redirects once for a stale id while the project list keeps updating (1871)', async () => {
        projects.value = [alpha, beta];
        routeParams.id = 'from-the-other-workspace';
        mountTree();
        for (let i = 0; i < 5; i++) {
            projects.value = [...projects.value, { ...beta, _id: `extra-${i}` }];
            await flushPromises();
        }
        expect(toast.info).toHaveBeenCalledTimes(1);
        expect(push).toHaveBeenCalledTimes(1);
    });

    it('selectProject keeps the current tab when the project has it, else its default', () => {
        projects.value = [alpha, beta];
        routeParams.id = 'p1';
        routeQuery.tab = 'ProjectListView';
        const { wrapper } = mountTree();
        wrapper.vm.selectProject({ _id: 'p2' }, true);
        expect(push).toHaveBeenLastCalledWith(expect.objectContaining({ params: { cid: 'company-1', id: 'p2' }, query: { tab: 'ProjectListView' } }));
        routeQuery.tab = 'Gantt';
        wrapper.vm.selectProject({ _id: 'p1' }, true);
        expect(push).toHaveBeenLastCalledWith(expect.objectContaining({ query: { tab: 'KanbanView' } }));
    });

    it('loads the sprint and folder tree when a folder deep link opens a global-permission project (PRJ-07)', async () => {
        projects.value = [alpha, beta];
        routeParams.id = 'p1';
        routeParams.folderId = 'f1';
        mountTree();
        await flushPromises();
        expect(setSprints).toHaveBeenCalledWith({ projectId: 'p1' });
        expect(setFolders).toHaveBeenCalledWith({ projectId: 'p1' });
    });

    it('loads the tree for a global-permission project opened without a folder', async () => {
        projects.value = [alpha, beta];
        routeParams.id = 'p1';
        mountTree();
        await flushPromises();
        expect(setSprints).toHaveBeenCalledWith({ projectId: 'p1' });
        expect(setFolders).toHaveBeenCalledWith({ projectId: 'p1' });
    });

    /* The board hangs its tasks off project.sprintsObj, and a sprint created through
       POST /api/v1/sprint is written only to the sprints collection — so a project
       document that embeds no sprintsObj must still end up with one to render. */
    it('makes a sprint that exists only in the sprints collection visible on the project', async () => {
        const project = { _id: 'p3', ProjectName: 'Gamma', isGlobalPermission: true, ProjectRequiredComponent: [{ keyName: 'ProjectListView' }] };
        const sprint = { _id: 's9', name: 'Sprint from the API', projectId: 'p3', deletedStatusKey: 0 };
        setSprints.mockResolvedValueOnce([sprint]);
        setFolders.mockResolvedValueOnce([]);

        projects.value = [project];
        routeParams.id = 'p3';
        mountTree();
        await flushPromises();

        expect(project.sprintsObj).toEqual({ s9: { ...sprint, id: 's9' } });
    });

    it('files a sprint that lives in a folder under that folder rather than the project root', async () => {
        const project = { _id: 'p4', ProjectName: 'Delta', isGlobalPermission: true, ProjectRequiredComponent: [{ keyName: 'ProjectListView' }] };
        const sprint = { _id: 's10', name: 'Foldered', projectId: 'p4', folderId: 'f9', deletedStatusKey: 0 };
        setSprints.mockResolvedValueOnce([sprint]);
        setFolders.mockResolvedValueOnce([{ _id: 'f9', name: 'Folder', projectId: 'p4', deletedStatusKey: 0 }]);

        projects.value = [project];
        routeParams.id = 'p4';
        mountTree();
        await flushPromises();

        expect(project.sprintsObj).toEqual({});
        expect(project.sprintsfolders.f9.sprintsObj.s10).toMatchObject({ _id: 's10', id: 's10', folderName: 'Folder' });
    });

    it('drops a folder it folded in earlier once the list no longer returns it, and nothing it did not add', async () => {
        const project = {
            _id: 'p6', ProjectName: 'Zeta', isGlobalPermission: true, ProjectRequiredComponent: [{ keyName: 'ProjectListView' }],
            sprintsfolders: { embedded: { folderId: 'embedded', name: 'Embedded', sprintsObj: {} } }
        };
        const folder = (id) => ({ _id: id, name: id, projectId: 'p6', deletedStatusKey: 0, parentFolderId: null });
        setFolders.mockResolvedValueOnce([folder('f20'), folder('f21')]);
        projects.value = [project];
        routeParams.id = 'p6';
        const { wrapper } = mountTree();
        await flushPromises();
        expect(Object.keys(project.sprintsfolders).sort()).toEqual(['embedded', 'f20', 'f21']);

        setFolders.mockResolvedValueOnce([folder('f20')]);
        await wrapper.vm.loadSprintFolderData('p6', true);
        expect(Object.keys(project.sprintsfolders).sort()).toEqual(['embedded', 'f20']);
    });

    it('keeps the map flat and gives every folder its parent, null at the top level', async () => {
        const project = { _id: 'p5', ProjectName: 'Epsilon', isGlobalPermission: true, ProjectRequiredComponent: [{ keyName: 'ProjectListView' }] };
        setSprints.mockResolvedValueOnce([{ _id: 's11', name: 'Nested', projectId: 'p5', folderId: 'f11', deletedStatusKey: 0 }]);
        setFolders.mockResolvedValueOnce([
            { _id: 'f10', name: 'Parent', projectId: 'p5', deletedStatusKey: 0, parentFolderId: null },
            { _id: 'f11', name: 'Sub', projectId: 'p5', deletedStatusKey: 0, parentFolderId: 'f10' },
            { _id: 'f12', name: 'Before subfolders', projectId: 'p5', deletedStatusKey: 0 }
        ]);

        projects.value = [project];
        routeParams.id = 'p5';
        mountTree();
        await flushPromises();

        expect(Object.keys(project.sprintsfolders).sort()).toEqual(['f10', 'f11', 'f12']);
        expect(project.sprintsfolders.f10.parentFolderId).toBeNull();
        expect(project.sprintsfolders.f11.parentFolderId).toBe('f10');
        expect(project.sprintsfolders.f12.parentFolderId).toBeNull();
        expect(project.sprintsfolders.f10.sprintsObj).toEqual({});
        expect(project.sprintsfolders.f11.sprintsObj.s11).toMatchObject({ id: 's11', folderName: 'Sub' });
    });

    describe('when the project list is read again', () => {
        const sprint = { _id: 's9', name: 'List', projectId: 'p7', deletedStatusKey: 0 };
        const row = () => ({ _id: 'p7', ProjectName: 'Eta', isGlobalPermission: true, statusType: 'active', sprintsObj: {}, ProjectRequiredComponent: [{ keyName: 'ProjectListView' }] });
        let store;
        const cleared = () => { store.state.projectData.allProjects = []; };
        const answered = () => store.commit('projectData/mutateProjects', [{ op: 'added', snap: null, data: row() }]);
        const lists = () => Object.keys(store.getters['projectData/projects'].data[0].sprintsObj);

        const open = async () => {
            const waiting = [];
            let asked = true;
            apiRequest.mockImplementation((method, url) => new Promise((resolve) => {
                const answer = () => resolve({ data: url.includes('collection=sprints') ? [{ ...sprint }] : [] });
                if (asked) waiting.push(answer); else answer();
            }));
            store = createStore({
                modules: {
                    projectData: { ...projectDataModule, state: () => ({ allProjects: [], sprints: {}, folders: {}, currentProjectDetails: {} }) },
                    settings: { namespaced: true, getters: { companyUserDetail: () => ({ roleType: 1 }) } }
                }
            });
            answered();
            const follow = watch(() => store.getters['projectData/projects'], (known) => { projects.value = structuredClone(JSON.parse(JSON.stringify(known.data || []))); }, { deep: true, immediate: true });
            routeParams.id = 'p7';
            const Host = defineComponent({ setup() { return useProjectTree(ref({})); }, render: () => null });
            mounted.push(mount(Host, { global: { plugins: [store] } }), { unmount: follow });
            await flushPromises();
            return () => { asked = false; waiting.splice(0).forEach((answer) => answer()); };
        };

        it('keeps the lists that were loaded before it was asked for', async () => {
            const listsAnswer = await open();
            listsAnswer();
            await flushPromises();
            expect(lists()).toEqual(['s9']);
            cleared();
            await flushPromises();
            answered();
            await flushPromises();
            expect(lists()).toEqual(['s9']);
        });

        it('keeps the lists when two reads were on their way at once', async () => {
            const listsAnswer = await open();
            listsAnswer();
            await flushPromises();
            answered();
            await flushPromises();
            expect(lists()).toEqual(['s9']);
        });

        it('gets the lists that were loaded while it was on its way', async () => {
            const listsAnswer = await open();
            cleared();
            await flushPromises();
            listsAnswer();
            await flushPromises();
            answered();
            await flushPromises();
            expect(lists()).toEqual(['s9']);
        });
    });
});
