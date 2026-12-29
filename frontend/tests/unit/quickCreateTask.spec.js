import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils';
import { createStore } from 'vuex';
import { nextTick } from 'vue';

const { apiRequest, create, openTask, route, perms, ensure } = vi.hoisted(() => ({
    apiRequest: vi.fn(),
    create: vi.fn(),
    openTask: vi.fn(),
    route: { name: 'Home', params: {}, query: {} },
    perms: {},
    ensure: vi.fn()
}));

vi.mock('@/services', () => ({ apiRequest }));
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: vi.fn(() => Promise.resolve()) }) }));
vi.mock('@/utils/TaskOperations', () => ({ default: { create } }));
vi.mock('@/components/organisms/TaskDetailOverlay/useTaskOverlay', () => ({ openTask }));
vi.mock('@/components/molecules/Home/usePersonalList', () => ({ usePersonalList: () => ({ ensure }) }));
vi.mock('@/composable/commonFunction', () => ({ taskPlanPermission: () => ({ checkTaskPerSprintPermisssion: () => Promise.resolve(true) }) }));
vi.mock('@/composable', () => ({
    useCustomComposable: () => ({
        checkPermission: (path, globalPermission = true, options = {}) => {
            const rules = options.gettersVal ? options.gettersVal['settings/projectRules'] : null;
            const key = `${globalPermission === false ? 'project' : 'global'}:${path}`;
            if (rules && rules.denyAll) return null;
            return perms[key] === undefined ? true : perms[key];
        }
    }),
    useGetterFunctions: () => ({ getUser: (id) => ({ id, _id: id, Employee_Name: id === 'user-1' ? 'Me Myself' : `User ${id}` }) })
}));

import {
    assigneeIdsFor,
    canCreateTasksIn,
    closeQuickCreate,
    creatableProjects,
    epicFieldsFor,
    epicPayload,
    listsOf,
    openQuickCreate,
    pickDefaultProject,
    pickDefaultSprint,
    quickCreate,
    readDraft,
    readLastProject,
    rememberLastProject,
    submitIntent
} from '@/components/organisms/QuickCreateTask/quickCreateTask';
import { readCreated, rememberCreated } from '@/components/organisms/QuickCreateTask/placeInference';
import QuickCreateTask from '@/components/organisms/QuickCreateTask/QuickCreateTask.vue';
import { bindShortcut, handleShortcutKey } from '@/composable/shortcuts';

const STATUSES = [
    { name: 'To Do', key: 1, value: 'to_do', type: 'default_active' },
    { name: 'Doing', key: 2, value: 'doing', type: 'active' },
    { name: 'Done', key: 3, value: 'done', type: 'close' }
];
const TYPES = [{ key: 1, value: 'task', name: 'Task' }];
const project = (id, extra = {}) => ({
    _id: id, ProjectName: `Project ${id}`, CompanyId: 'company-1', ProjectCode: id.toUpperCase(), lastTaskId: 4,
    taskStatusData: STATUSES, taskTypeCounts: TYPES, AssigneeUserId: ['user-1', 'user-2'], isGlobalPermission: true, statusType: 'active', ...extra
});
const PERSONAL = project('personal', { ProjectName: 'Personal', isPersonal: true, AssigneeUserId: ['user-1'] });
const ALPHA = project('alpha', { apps: [{ key: 'Priority' }] });
const BETA = project('beta', { sprintsObj: { 'beta-s2': { _id: 'beta-s2', id: 'beta-s2', name: 'beta second', tasks: 2, projectId: 'beta' } } });
const CLOSED = project('closed', { statusType: 'close' });
const SPECIFIC = project('specific', { isGlobalPermission: false });

describe('the c shortcut', () => {
    const ev = (init = {}, target = document.body) => ({ key: 'c', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false, isComposing: false, defaultPrevented: false, target, preventDefault() {}, ...init });
    const el = (tag, attrs = {}) => { const e = document.createElement(tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); document.body.appendChild(e); return e; };
    const fires = (event, options) => handleShortcutKey(event, options) === 'create-task';
    let unbind = () => {};
    beforeEach(() => { unbind = bindShortcut('create-task', () => {}); });
    afterEach(() => unbind());

    it('opens on a bare c outside text fields', () => {
        expect(fires(ev())).toBe(true);
        expect(fires(ev({}, el('button')))).toBe(true);
        expect(fires(ev({}, el('input', { type: 'checkbox' })))).toBe(true);
    });

    it('never fires with a modifier, on repeat, while composing or once handled', () => {
        ['metaKey', 'ctrlKey', 'altKey', 'shiftKey', 'repeat', 'isComposing', 'defaultPrevented'].forEach((flag) => {
            expect(fires(ev({ [flag]: true }))).toBe(false);
        });
        expect(fires(ev({ key: 'C' }))).toBe(false);
        expect(fires(ev({ key: 'x' }))).toBe(false);
    });

    it('leaves text fields, selects and editors alone', () => {
        expect(fires(ev({}, el('input', { type: 'text' })))).toBe(false);
        expect(fires(ev({}, el('input')))).toBe(false);
        expect(fires(ev({}, el('textarea')))).toBe(false);
        expect(fires(ev({}, el('select')))).toBe(false);
        const editor = el('div', { contenteditable: 'true' });
        const inner = document.createElement('p');
        editor.appendChild(inner);
        expect(fires(ev({}, inner))).toBe(false);
    });

    it('does nothing while a dialog is open', () => {
        expect(fires(ev(), { dialogOpen: true })).toBe(false);
    });
});

describe('Enter in the create dialog', () => {
    const key = (init) => ({ key: 'Enter', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, isComposing: false, ...init });

    it('creates on Enter, creates and opens on Cmd or Ctrl+Enter, and keeps going on Shift+Enter', () => {
        expect(submitIntent(key())).toBe('create');
        expect(submitIntent(key({ metaKey: true }))).toBe('open');
        expect(submitIntent(key({ ctrlKey: true }))).toBe('open');
        expect(submitIntent(key({ shiftKey: true }))).toBe('another');
    });

    it('keeps going on a plain Enter when "Create another" is on, and ignores other keys', () => {
        expect(submitIntent(key(), { keepOpen: true })).toBe('another');
        expect(submitIntent(key({ metaKey: true }), { keepOpen: true })).toBe('open');
        expect(submitIntent(key({ key: 'a' }))).toBe(null);
        expect(submitIntent(key({ isComposing: true }))).toBe(null);
    });
});

describe('the default project', () => {
    const projects = [PERSONAL, ALPHA, BETA];

    it('prefers the project asked for, then the one on screen, then the last used', () => {
        expect(pickDefaultProject({ requestedId: 'beta', routeProjectId: 'alpha', lastUsedId: 'alpha', projects })).toBe('beta');
        expect(pickDefaultProject({ routeProjectId: 'alpha', lastUsedId: 'beta', projects })).toBe('alpha');
        expect(pickDefaultProject({ routeProjectId: '', lastUsedId: 'beta', projects })).toBe('beta');
    });

    it('falls back to the personal list when the others are unknown or not allowed', () => {
        expect(pickDefaultProject({ routeProjectId: 'closed', lastUsedId: 'gone', projects })).toBe('personal');
        expect(pickDefaultProject({ projects: [ALPHA] })).toBe('alpha');
        expect(pickDefaultProject({ projects: [] })).toBe('');
    });

    it('remembers the last project per company and user', () => {
        const store = new Map();
        const storage = { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v) };
        rememberLastProject('company-1', 'user-1', 'beta', storage);
        expect(readLastProject('company-1', 'user-1', storage)).toBe('beta');
        expect(readLastProject('company-1', 'user-2', storage)).toBe('');
        expect(readLastProject('company-2', 'user-1', storage)).toBe('');
    });

    it('opens the list on screen when it belongs to the project, else the first list', () => {
        const lists = [{ id: 's1' }, { id: 's2' }];
        expect(pickDefaultSprint(lists, 's2')).toBe('s2');
        expect(pickDefaultSprint(lists, 'other')).toBe('s1');
        expect(pickDefaultSprint([], 's1')).toBe('');
    });

    it('leaves out a completed sprint, which takes no new task', () => {
        const names = listsOf([{ _id: 's1', name: 'Sprint 1', state: 'closed' }, { _id: 's2', name: 'Sprint 2', state: 'active' }, { _id: 's3', name: 'Backlog' }]).map((list) => list.name);
        expect(names).toEqual(['Sprint 2', 'Backlog']);
    });

    it('drops deleted lists and lists in deleted folders', () => {
        const lists = listsOf(
            [{ _id: 'a', name: 'A' }, { _id: 'b', name: 'B', deletedStatusKey: 1 }, { _id: 'c', name: 'C', folderId: 'f1' }, { _id: 'd', name: 'D', folderId: 'f2' }],
            [{ _id: 'f1', name: 'Folder' }, { _id: 'f2', name: 'Gone', deletedStatusKey: 1 }]
        );
        expect(lists.map((l) => l.id)).toEqual(['a', 'c']);
        expect(lists[1].folderName).toBe('Folder');
    });
});

describe('the projects offered', () => {
    const allow = (map = {}) => (path, p) => {
        const value = map[`${p._id}:${path}`];
        return value === undefined ? true : value;
    };

    it('applies the in-project rule: task create and task list, on an open, ready project', () => {
        expect(canCreateTasksIn(ALPHA, allow())).toBe(true);
        expect(canCreateTasksIn(ALPHA, allow({ 'alpha:task.task_create': null }))).toBe(false);
        expect(canCreateTasksIn(ALPHA, allow({ 'alpha:task.task_list': false }))).toBe(false);
        expect(canCreateTasksIn(CLOSED, allow())).toBe(false);
        expect(canCreateTasksIn(project('deleted', { deletedStatusKey: 1 }), allow())).toBe(false);
        expect(canCreateTasksIn(project('bare', { taskTypeCounts: [] }), allow())).toBe(false);
    });

    it('lists the personal list first, then the allowed projects by name', () => {
        const list = creatableProjects([BETA, CLOSED, ALPHA, PERSONAL], allow({ 'beta:task.task_create': false }));
        expect(list.map((p) => p._id)).toEqual(['personal', 'alpha']);
    });
});

const store = (extra = {}) => createStore({
    modules: {
        projectData: { namespaced: true, getters: { allProjects: () => ({ data: extra.projects || [PERSONAL, ALPHA, BETA, CLOSED] }) }, mutations: { mutateSprints: vi.fn() } },
        settings: {
            namespaced: true,
            getters: {
                companyUserDetail: () => ({ roleType: 3 }),
                rules: () => ({ task: {} }),
                projectRawRules: () => [],
                selectedCompany: () => ({ planFeature: { projectProjectApp: true } }),
                companyOwnerDetail: () => ({ userId: 'owner-1' }),
                companyPriority: () => [{ name: 'High', value: 'HIGH' }, { name: 'Medium', value: 'MEDIUM' }, { name: 'Low', value: 'LOW' }]
            }
        }
    }
});

const mounted = [];
const mountDialog = async (extra) => {
    const wrapper = mount(QuickCreateTask, { attachTo: document.body, global: { plugins: [store(extra)], stubs: { ShellIcon: true } } });
    mounted.push(wrapper);
    await flushPromises();
    return wrapper;
};
const open = async (wrapper, request) => {
    openQuickCreate(request);
    await flushPromises();
    await nextTick();
};
// The dialog teleports to <body>, outside the wrapper's own element.
const $ = (selector) => {
    const el = document.body.querySelector(selector);
    return el ? new DOMWrapper(el) : { exists: () => false };
};
const field = (wrapper, name) => $(`[data-field="${name}"]`);
const title = (wrapper) => field(wrapper, 'title');
const enter = (wrapper, init = {}) => title(wrapper).trigger('keydown', { key: 'Enter', ...init });

beforeEach(() => {
    closeQuickCreate();
    Object.keys(perms).forEach((k) => delete perms[k]);
    Object.assign(route, { name: 'Home', params: {}, query: {} });
    try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* jsdom storage */ }
    apiRequest.mockReset();
    apiRequest.mockImplementation((type, url) => {
        if (url.includes('collection=sprints')) {
            const pid = url.split('/').slice(-1)[0].split('?')[0];
            return Promise.resolve({ data: [{ _id: `${pid}-s1`, name: `${pid} list`, value: 1 }, { _id: `${pid}-s2`, name: `${pid} second`, value: 2 }] });
        }
        if (url.includes('collection=folders')) return Promise.resolve({ data: [] });
        if (url.includes('/api/v1/projectRules/')) return Promise.resolve({ data: [] });
        return Promise.resolve({ data: {} });
    });
    create.mockReset();
    create.mockResolvedValue({ status: true, id: 'new-task-1' });
    openTask.mockReset();
    ensure.mockReset();
    ensure.mockResolvedValue({ project: PERSONAL, sprint: { _id: 'personal-s', name: 'Personal', value: 1 } });
});

afterEach(() => {
    mounted.splice(0).forEach((w) => w.unmount());
    closeQuickCreate();
});

describe('QuickCreateTask', () => {
    it('is a labelled modal dialog with the title field focused', async () => {
        const wrapper = await mountDialog();
        expect($('[role="dialog"]').exists()).toBe(false);
        await open(wrapper);
        const dialog = $('[role="dialog"]');
        expect(dialog.attributes('aria-modal')).toBe('true');
        expect(document.getElementById(dialog.attributes('aria-labelledby'))).not.toBeNull();
        expect(document.activeElement).toBe(title(wrapper).element);
    });

    it('draws open when it was asked for before it had loaded', async () => {
        openQuickCreate({ name: 'Asked early' });
        const wrapper = await mountDialog();
        expect($('[role="dialog"]').exists()).toBe(true);
        expect(title(wrapper).element.value).toBe('Asked early');
    });

    it('defaults to the project on screen and offers only projects the user may create in', async () => {
        perms['global:task.task_list'] = true;
        Object.assign(route, { name: 'ProjectSprint', params: { id: 'beta', sprintId: 'beta-s2' } });
        const wrapper = await mountDialog();
        await open(wrapper);
        const select = field(wrapper, 'project');
        expect(select.element.value).toBe('beta');
        const offered = select.findAll('option').map((o) => o.attributes('value'));
        expect(offered).toEqual(['personal', 'alpha', 'beta']);
    });

    it('hides a project whose own rules deny task creation', async () => {
        apiRequest.mockImplementation((type, url) => {
            if (url.includes('/api/v1/projectRules/specific')) return Promise.resolve({ data: [{ _id: 'r', isParent: true, key: 'denyAll', name: 'deny' }] });
            if (url.includes('collection=')) return Promise.resolve({ data: [] });
            return Promise.resolve({ data: {} });
        });
        perms['project:task.task_create'] = null;
        const wrapper = await mountDialog({ projects: [PERSONAL, ALPHA, SPECIFIC] });
        await open(wrapper);
        const offered = field(wrapper, 'project').findAll('option').map((o) => o.attributes('value'));
        expect(offered).toEqual(['personal', 'alpha']);
    });

    it('falls back to the last used project, else the personal list', async () => {
        const wrapper = await mountDialog();
        await open(wrapper);
        expect(field(wrapper, 'project').element.value).toBe('personal');
        closeQuickCreate();
        await flushPromises();
        rememberLastProject('company-1', 'user-1', 'alpha');
        await open(wrapper);
        expect(field(wrapper, 'project').element.value).toBe('alpha');
    });

    it('shows status, assignee and due date in one row, and priority only where the project has it', async () => {
        const wrapper = await mountDialog();
        await open(wrapper, { projectId: 'beta' });
        expect(field(wrapper, 'status').element.value).toBe('1');
        expect(field(wrapper, 'assignee').element.value).toBe('user-1');
        expect(field(wrapper, 'due').exists()).toBe(true);
        expect(field(wrapper, 'priority').exists()).toBe(false);
        await field(wrapper, 'project').setValue('alpha');
        await flushPromises();
        expect(field(wrapper, 'priority').exists()).toBe(true);
    });

    it('creates on Enter through the list\'s create helper, closes and offers to open the task', async () => {
        Object.assign(route, { name: 'ProjectSprint', params: { id: 'beta', sprintId: 'beta-s2' } });
        const wrapper = await mountDialog();
        await open(wrapper);
        await title(wrapper).setValue('Write the brief');
        await enter(wrapper);
        await flushPromises();

        expect(create).toHaveBeenCalledTimes(1);
        const payload = create.mock.calls[0][0];
        expect(payload.data).toMatchObject({
            TaskName: 'Write the brief', ProjectID: 'beta', sprintId: 'beta-s2', statusKey: 1, AssigneeUserId: ['user-1'], isParentTask: true, CompanyId: 'company-1'
        });
        expect(payload.projectData).toMatchObject({ _id: 'beta', ProjectCode: 'BETA' });
        expect(quickCreate.open).toBe(false);
        expect(readLastProject('company-1', 'user-1')).toBe('beta');

        const done = $('[data-created]');
        expect(done.text()).toContain('QuickCreate.created');
        await done.find('button').trigger('click');
        expect(openTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'beta', sprintId: 'beta-s2', taskId: 'new-task-1', companyId: 'company-1' }));
    });

    it('creates and opens the task on Cmd or Ctrl+Enter', async () => {
        const wrapper = await mountDialog();
        await open(wrapper, { projectId: 'alpha' });
        await title(wrapper).setValue('Open me after');
        await enter(wrapper, { metaKey: true });
        await flushPromises();
        expect(create).toHaveBeenCalledTimes(1);
        expect(quickCreate.open).toBe(false);
        expect(openTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'alpha', sprintId: 'alpha-s1', taskId: 'new-task-1' }));
    });

    it('stays open with an empty, focused title after Shift+Enter or with "Create another" on', async () => {
        const wrapper = await mountDialog();
        await open(wrapper, { projectId: 'alpha' });
        await title(wrapper).setValue('First of many');
        await enter(wrapper, { shiftKey: true });
        await flushPromises();
        expect(create).toHaveBeenCalledTimes(1);
        expect(quickCreate.open).toBe(true);
        expect(title(wrapper).element.value).toBe('');
        expect(document.activeElement).toBe(title(wrapper).element);

        await field(wrapper, 'another').setValue(true);
        await title(wrapper).setValue('Second of many');
        await enter(wrapper);
        await flushPromises();
        expect(create).toHaveBeenCalledTimes(2);
        expect(create.mock.calls[1][0].data.ProjectID).toBe('alpha');
        expect(quickCreate.open).toBe(true);
    });

    it('refuses a title under three characters without calling the API', async () => {
        const wrapper = await mountDialog();
        await open(wrapper);
        await title(wrapper).setValue('ab');
        await enter(wrapper);
        await flushPromises();
        expect(create).not.toHaveBeenCalled();
        expect(quickCreate.open).toBe(true);
        expect(title(wrapper).attributes('aria-invalid')).toBe('true');
    });

    it('says what is wrong with the name right under the name, and ties the two together', async () => {
        const wrapper = await mountDialog();
        await open(wrapper);
        await title(wrapper).setValue('ab');
        await enter(wrapper);
        await flushPromises();
        const message = title(wrapper).element.nextElementSibling;
        expect(message.textContent).toBe('QuickCreate.name_too_short');
        expect(message.getAttribute('role')).toBe('alert');
        expect(title(wrapper).attributes('aria-describedby')).toBe(message.id);
        expect(document.body.querySelectorAll('.qct__error')).toHaveLength(1);

        await title(wrapper).setValue('abc');
        expect(document.body.querySelectorAll('.qct__error')).toHaveLength(0);
        expect(title(wrapper).attributes('aria-describedby')).toBeUndefined();
    });

    it('keeps a failure that is not about the name at the foot of the form', async () => {
        create.mockResolvedValue({ status: false });
        const wrapper = await mountDialog();
        await open(wrapper);
        await title(wrapper).setValue('A fine name');
        await enter(wrapper);
        await flushPromises();
        const message = document.body.querySelector('.qct__error');
        expect(message.nextElementSibling.classList.contains('qct__foot')).toBe(true);
        expect(title(wrapper).attributes('aria-invalid')).toBe('false');
        expect(title(wrapper).attributes('aria-describedby')).toBeUndefined();
    });

    it('closes on Escape and keeps a typed title as a draft for the session', async () => {
        const wrapper = await mountDialog();
        await open(wrapper);
        await title(wrapper).setValue('Half a thought');
        await $('[role="dialog"]').trigger('keydown', { key: 'Escape' });
        expect(quickCreate.open).toBe(false);
        expect(readDraft()).toBe('Half a thought');
        await open(wrapper);
        expect(title(wrapper).element.value).toBe('Half a thought');
    });
});

describe('the place filled in for the person', () => {
    const visits = (data) => apiRequest.mockImplementation((type, url) => {
        if (url.startsWith('/api/v2/recent-visits')) return Promise.resolve({ data: { status: true, data } });
        if (url.includes('collection=sprints')) {
            const pid = url.split('/').slice(-1)[0].split('?')[0];
            return Promise.resolve({ data: [{ _id: `${pid}-s1`, name: `${pid} list`, value: 1 }, { _id: `${pid}-s2`, name: `${pid} second`, value: 2 }] });
        }
        if (url.includes('collection=folders')) return Promise.resolve({ data: [] });
        if (url.includes('/api/v1/projectRules/')) return Promise.resolve({ data: [] });
        return Promise.resolve({ data: {} });
    });

    it('is the project and list the person last had open, when they are not in a project', async () => {
        visits([{ type: 'sprint', id: 'beta-s2', projectId: 'beta', route: { projectId: 'beta', sprintId: 'beta-s2' } }]);
        const wrapper = await mountDialog();
        await open(wrapper);
        expect(field(wrapper, 'project').element.value).toBe('beta');
        expect(field(wrapper, 'list').element.value).toBe('beta-s2');
    });

    it('is the project and list the person is in, ahead of where they were before', async () => {
        visits([{ type: 'sprint', id: 'beta-s2', projectId: 'beta', route: { projectId: 'beta', sprintId: 'beta-s2' } }]);
        Object.assign(route, { name: 'ProjectSprint', params: { id: 'alpha', sprintId: 'alpha-s2' } });
        const wrapper = await mountDialog();
        await open(wrapper);
        expect(field(wrapper, 'project').element.value).toBe('alpha');
        expect(field(wrapper, 'list').element.value).toBe('alpha-s2');
        expect(apiRequest.mock.calls.some(([, url]) => url.startsWith('/api/v2/recent-visits'))).toBe(false);
    });

    it('is the project, list, assignee and date of the task made a moment ago', async () => {
        const soon = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
        const due = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
        rememberCreated('company-1', 'user-1', { projectId: 'alpha', sprintId: 'alpha-s2', assigneeId: 'user-2', due });
        const wrapper = await mountDialog();
        await open(wrapper);
        expect(field(wrapper, 'project').element.value).toBe('alpha');
        expect(field(wrapper, 'list').element.value).toBe('alpha-s2');
        expect(field(wrapper, 'assignee').element.value).toBe('user-2');
        expect(field(wrapper, 'due').element.value).toBe(due);
    });

    it('remembers the list, assignee and date it just made a task with', async () => {
        Object.assign(route, { name: 'ProjectSprint', params: { id: 'beta', sprintId: 'beta-s2' } });
        const wrapper = await mountDialog();
        await open(wrapper);
        await field(wrapper, 'assignee').setValue('user-2');
        await field(wrapper, 'due').setValue('2099-01-05');
        await title(wrapper).setValue('Write the brief');
        await enter(wrapper);
        await flushPromises();
        expect(readCreated('company-1', 'user-1')).toMatchObject({ projectId: 'beta', sprintId: 'beta-s2', assigneeId: 'user-2', due: '2099-01-05' });
    });

    it('starts with the name the palette typed', async () => {
        const wrapper = await mountDialog();
        await open(wrapper, { name: 'Call supplier' });
        expect(title(wrapper).element.value).toBe('Call supplier');
    });
});

describe('who may be assigned from the create dialog', () => {
    const seat = { roleType: 3, status: 2, isDelete: false };
    const others = { AssigneeUserId: ['user-2', 'user-3'] };
    const ids = (chosen, extra = {}) => assigneeIdsFor(chosen, { me: 'user-1', seat, teams: [], rules: {}, mayAssignOthers: true, ...extra });

    it('offers the creator first in a project anyone in the workspace can open', () => {
        expect(ids(project('open', others))).toEqual(['user-1', 'user-2', 'user-3']);
    });

    it('keeps the project order when the creator is already on it', () => {
        expect(ids(project('open', { AssigneeUserId: ['user-2', 'user-1'] }))).toEqual(['user-2', 'user-1']);
    });

    it('leaves the creator out of a private project that does not hold them', () => {
        expect(ids(project('closed-door', { ...others, isPrivateSpace: true }))).toEqual(['user-2', 'user-3']);
    });

    it('offers the creator in a private project they are on through a team', () => {
        const viaTeam = project('team-door', { AssigneeUserId: ['user-2', 'tId_team1'], isPrivateSpace: true });
        expect(ids(viaTeam, { teams: [{ _id: 'team1', assigneeUsersArray: ['user-1'] }] })).toEqual(['user-1', 'user-2', 'tId_team1']);
    });

    it('leaves out a creator whose seat is cancelled', () => {
        expect(ids(project('open', others), { seat: { ...seat, status: 3 } })).toEqual(['user-2', 'user-3']);
    });

    it('offers only the creator on the personal list or without the right to assign others', () => {
        expect(ids(PERSONAL)).toEqual(['user-1']);
        expect(ids(project('open', others), { mayAssignOthers: false })).toEqual(['user-1']);
    });

    it('lists the creator in the dialog and assigns the task to them by default', async () => {
        const wrapper = await mountDialog({ projects: [PERSONAL, project('open', others)] });
        await open(wrapper, { projectId: 'open' });
        const offered = [...document.body.querySelectorAll('[data-field="assignee"] option')].map((option) => option.value);
        expect(offered).toEqual(expect.arrayContaining(['user-1', 'user-2', 'user-3']));
        expect(field(wrapper, 'assignee').element.value).toBe('user-1');
    });
});

describe('epics in the create dialog', () => {
    const EPICS = [
        { _id: 'epic-1', name: 'Checkout redesign', color: '#3366ff' },
        { _id: 'epic-2', name: 'Search', color: '#22aa66' }
    ];
    const withEpics = (projectEpics = { alpha: EPICS }) => {
        const base = apiRequest.getMockImplementation();
        apiRequest.mockImplementation((type, url, body) => {
            if (type === 'get' && url.startsWith('/api/v2/epics?projectId=')) {
                const pid = url.split('=')[1];
                return Promise.resolve({ data: { status: true, data: projectEpics[pid] || [] } });
            }
            if (type === 'post' && url === '/api/v2/epics') return Promise.resolve({ data: { status: true, data: { _id: 'epic-new', ...body } } });
            return base(type, url, body);
        });
    };
    const epicReads = () => apiRequest.mock.calls.filter(([type, url]) => type === 'get' && url.startsWith('/api/v2/epics?'));

    it('keeps the epic it was opened with, and forgets it on close', () => {
        openQuickCreate({ projectId: 'alpha', epicId: 'epic-2' });
        expect(quickCreate.epicId).toBe('epic-2');
        closeQuickCreate();
        expect(quickCreate.epicId).toBe('');
    });

    it('puts an epic in the task only in Task mode and only when it is a live epic of the project', () => {
        expect(epicFieldsFor('task', 'epic-1', EPICS)).toEqual({ epicId: 'epic-1' });
        expect(epicFieldsFor('epic', 'epic-1', EPICS)).toEqual({});
        expect(epicFieldsFor('task', '', EPICS)).toEqual({});
        expect(epicFieldsFor('task', 'gone', EPICS)).toEqual({});
        expect(epicFieldsFor('task', 'epic-1', null)).toEqual({ epicId: 'epic-1' });
    });

    it('sends a name, the summary when given, and the creator as owner', () => {
        expect(epicPayload({ name: ' Launch ', description: '  ', projectId: 'alpha', me: 'user-1' }))
            .toEqual({ name: 'Launch', projectId: 'alpha', priority: 'medium', ownerUserId: 'user-1' });
        expect(epicPayload({ name: 'Launch', description: 'Why', projectId: 'alpha' }).description).toBe('Why');
    });

    it('offers the project\'s live epics and creates the task in the one chosen', async () => {
        withEpics();
        const wrapper = await mountDialog();
        await open(wrapper, { projectId: 'alpha' });
        const select = field(wrapper, 'epic');
        expect(select.findAll('option').map((o) => o.text())).toEqual(['Epics.no_epic', 'Checkout redesign', 'Search']);
        expect(select.element.value).toBe('');
        await select.setValue('epic-1');
        await title(wrapper).setValue('Card form');
        await enter(wrapper);
        await flushPromises();
        expect(create.mock.calls[0][0].data.epicId).toBe('epic-1');
    });

    it('shows no epic field for a project without epics, and reads the epics again for another project', async () => {
        withEpics();
        const wrapper = await mountDialog();
        await open(wrapper, { projectId: 'beta' });
        expect(field(wrapper, 'epic').exists()).toBe(false);
        await field(wrapper, 'project').setValue('alpha');
        await flushPromises();
        expect(field(wrapper, 'epic').exists()).toBe(true);
        expect(epicReads().map(([, url]) => url)).toEqual(['/api/v2/epics?projectId=beta', '/api/v2/epics?projectId=alpha']);
    });

    it('starts with the epic it was opened with, and without one the next time', async () => {
        withEpics();
        const wrapper = await mountDialog();
        await open(wrapper, { projectId: 'alpha', epicId: 'epic-2' });
        expect(field(wrapper, 'epic').element.value).toBe('epic-2');
        await title(wrapper).setValue('In search');
        await enter(wrapper);
        await flushPromises();
        expect(create.mock.calls[0][0].data.epicId).toBe('epic-2');
        await open(wrapper, { projectId: 'alpha' });
        expect(field(wrapper, 'epic').element.value).toBe('');
    });

    it('switches to Epic, hides the task fields and creates an epic with its summary', async () => {
        withEpics();
        const wrapper = await mountDialog();
        await open(wrapper, { projectId: 'alpha' });
        await field(wrapper, 'mode-epic').trigger('click');
        for (const name of ['list', 'epic', 'template', 'status', 'assignee', 'due']) expect(field(wrapper, name).exists()).toBe(false);
        await title(wrapper).setValue('Checkout v2');
        await field(wrapper, 'description').setValue('New payment flow');
        await enter(wrapper);
        await flushPromises();
        expect(create).not.toHaveBeenCalled();
        expect(apiRequest).toHaveBeenCalledWith('post', '/api/v2/epics', { name: 'Checkout v2', description: 'New payment flow', projectId: 'alpha', priority: 'medium', ownerUserId: 'user-1' });
        expect(quickCreate.open).toBe(false);
        expect($('[data-created]').text()).toContain('QuickCreate.epic_created');
    });

    it('remembers Epic mode for the session, and opens in Task mode when asked with an epic', async () => {
        withEpics();
        const wrapper = await mountDialog();
        await open(wrapper, { projectId: 'alpha' });
        await field(wrapper, 'mode-epic').trigger('click');
        closeQuickCreate();
        await flushPromises();
        await open(wrapper, { projectId: 'alpha' });
        expect(field(wrapper, 'mode-epic').attributes('aria-pressed')).toBe('true');
        closeQuickCreate();
        await flushPromises();
        await open(wrapper, { projectId: 'alpha', epicId: 'epic-1' });
        expect(field(wrapper, 'mode-task').attributes('aria-pressed')).toBe('true');
    });

    it('reads no epics in Epic mode and offers no Epic mode on the personal list', async () => {
        withEpics();
        sessionStorage.setItem('ah.quickCreate.mode', 'epic');
        const wrapper = await mountDialog();
        await open(wrapper, { projectId: 'alpha' });
        expect(epicReads()).toEqual([]);
        await field(wrapper, 'project').setValue('personal');
        await flushPromises();
        expect(field(wrapper, 'mode-epic').exists()).toBe(false);
        expect(field(wrapper, 'list').exists() || field(wrapper, 'status').exists()).toBe(true);
    });
});
