import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, reactive, ref } from 'vue';
import { createStore } from 'vuex';

const { projects } = await vi.hoisted(async () => ({ projects: (await import('vue')).ref([]) }));
vi.mock('@/locales/main', () => ({ i18n: { global: { t: (key) => key } } }));
vi.mock('@/views/Projects/helper', () => ({ useProjectsHelper: () => ({ projects }) }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), useRoute: () => ({ params: { id: 'p1' }, query: {} }) }));

import { useProjectTree } from '@/views/Projects/composables/useProjectTree';

/* The row the server sends: its own copy of the lists is empty. */
const row = () => ({ _id: 'p1', ProjectName: 'Alpha', sprintsObj: {}, ProjectRequiredComponent: [] });

describe('the open project when the project list is read again', () => {
    let held;
    let folds;
    let page;

    const open = async (sprints) => {
        held = reactive({ sprints: {}, folders: {} });
        folds = 0;
        const store = createStore({
            getters: {
                'projectData/sprints': () => held.sprints,
                'projectData/folders': () => held.folders,
                'projectData/projects': () => ({ data: projects.value }),
                'settings/companyUserDetail': () => ({ roleType: 1 })
            },
            mutations: {
                'projectData/mutateCurrentProjectDetails': () => {},
                'projectData/mutateProjects': (state, [{ data }]) => { folds += 1; projects.value = [data]; }
            },
            actions: {
                'projectData/setSprints': async () => { held.sprints = { p1: sprints }; return sprints; },
                'projectData/setFolders': async () => []
            }
        });
        projects.value = [row()];
        const Host = defineComponent({ setup: () => useProjectTree(ref({})), render: () => null });
        page = mount(Host, { global: { plugins: [store], provide: { $userId: ref('u1'), $companyId: ref('c1') } } });
        await flushPromises();
        await flushPromises();
    };

    afterEach(() => page.unmount());

    it('has its lists folded in again', async () => {
        await open([{ _id: 's1', name: 'List', projectId: 'p1' }]);
        expect(Object.keys(projects.value[0].sprintsObj)).toEqual(['s1']);

        projects.value = [row()];
        await flushPromises();
        expect(Object.keys(projects.value[0].sprintsObj)).toEqual(['s1']);
    });

    it.each([
        ['no list', []],
        ['only a list whose folder is gone', [{ _id: 's1', name: 'List', projectId: 'p1', folderId: 'gone' }]]
    ])('is left alone when it has %s', async (name, sprints) => {
        await open(sprints);
        const before = folds;

        projects.value = [row()];
        await flushPromises();
        expect(folds).toBe(before);
    });
});
