import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { nextTick, reactive, ref } from 'vue';

const { apiRequest, getters } = vi.hoisted(() => ({ apiRequest: vi.fn(), getters: {} }));
vi.mock('@/services', () => ({ apiRequest, apiRequestWithoutCompnay: vi.fn() }));
vi.mock('@/store/index', () => ({ default: { getters } }));
vi.mock('@/locales/main', () => ({ i18n: { global: { t: (key) => key } } }));
vi.mock('vuex', async (importOriginal) => ({ ...(await importOriginal()), useStore: () => ({ getters }) }));

import { useDocRights } from '@/components/molecules/Pages/useDocRights';

const [GUEST, OWNER, ADMIN, MEMBER] = [0, 1, 2, 3];
const LAUNCH = { _id: 'p1', isGlobalPermission: true };
const POLICIES = { _id: 'p2', isGlobalPermission: false };

const rows = (roles, projectId) => [
    { _id: 'section', key: 'project', name: 'Project', isParent: true, roles: [], projectId },
    { _id: 'row', key: 'project_docs', name: 'Docs', isParent: false, parentId: 'section', projectId, roles: Object.entries(roles).map(([key, permission]) => ({ key: Number(key), permission })) },
];
const arranged = (roles) => { const [section, row] = rows(roles); return { project: { ...section, project_docs: row } }; };

const helperFor = (project) => {
    let rights;
    mount({ setup() { rights = useDocRights(project); return () => null; } });
    return rights;
};
const rightsIn = (project) => helperFor(project).writesDocs;
const as = (roleType) => { getters['settings/companyUserDetail'] = { roleType }; };

beforeEach(() => {
    apiRequest.mockReset();
    Object.assign(getters, reactive({
        'settings/companyUserDetail': { roleType: MEMBER },
        'settings/rules': arranged({ [GUEST]: false, [MEMBER]: true }),
        'settings/projectRules': {},
        'settings/projectRawRules': [],
    }));
});

describe('whether a person\'s role writes docs', () => {
    it('follows the workspace row, in a project without rules of its own and outside every project', () => {
        for (const project of [undefined, {}, LAUNCH]) {
            as(MEMBER);
            expect(rightsIn(project).value).toBe(true);
            as(GUEST);
            expect(rightsIn(project).value).toBe(false);
        }
        expect(apiRequest).not.toHaveBeenCalled();
    });

    it('is no while the row holds nothing for the role', () => {
        getters['settings/rules'] = arranged({});
        expect(rightsIn(LAUNCH).value).toBe(false);
    });

    it('is always yes for an owner and an admin, whatever the project holds', () => {
        apiRequest.mockRejectedValue(new Error('offline'));
        for (const role of [OWNER, ADMIN]) {
            as(role);
            expect(rightsIn(LAUNCH).value).toBe(true);
            expect(rightsIn(POLICIES).value).toBe(true);
        }
    });

    it('reads the rules of the project on screen from the store', () => {
        getters['settings/projectRawRules'] = rows({}, 'p2');
        getters['settings/projectRules'] = arranged({ [MEMBER]: false });
        expect(rightsIn(POLICIES).value).toBe(false);
        expect(apiRequest).not.toHaveBeenCalled();
    });

    it('loads the rules of any other project that has its own, and offers nothing until they are here', async () => {
        getters['settings/projectRawRules'] = rows({}, 'p1');
        getters['settings/projectRules'] = arranged({ [MEMBER]: false });
        apiRequest.mockResolvedValue({ data: rows({ [MEMBER]: true }, 'p2') });
        const writes = rightsIn(POLICIES);
        expect(writes.value).toBe(false);
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('get', '/api/v1/projectRules/p2');
        expect(writes.value).toBe(true);
    });

    it('follows the project in view as it changes', async () => {
        apiRequest.mockResolvedValue({ data: rows({ [MEMBER]: false }, 'p2') });
        const project = ref(LAUNCH);
        const writes = rightsIn(project);
        expect(writes.value).toBe(true);
        project.value = POLICIES;
        await nextTick();
        await flushPromises();
        expect(writes.value).toBe(false);
    });

    it('knows which of some projects have rules of their own', () => {
        getters['projectData/projects'] = { data: [LAUNCH, POLICIES] };
        const { anyWithOwnRules } = helperFor();
        expect(anyWithOwnRules(['p1', 'p2'])).toBe(true);
        expect(anyWithOwnRules(['p1', 'elsewhere'])).toBe(false);
        expect(anyWithOwnRules([])).toBe(false);
    });
});
