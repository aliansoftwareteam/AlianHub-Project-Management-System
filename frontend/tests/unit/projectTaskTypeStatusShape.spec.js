import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { createStore } from 'vuex';
import { describe, expect, it, vi } from 'vitest';
import ProjectSettingSidebar from '@/components/atom/ProjectSettingSidebar/ProjectSettingSidebar.vue';
import { apiRequest } from '@/services';

vi.mock('@/store/index', () => ({
    default: {
        getters: {
            'settings/projectTaskType': [],
            'settings/projectStatusStore': [],
            'settings/projectTaskStatus': [],
        },
    },
}));
vi.mock('@/services', () => ({
    apiRequest: vi.fn(async () => ({ data: [] })),
    apiRequestWithoutCompnay: vi.fn(),
}));

const epic = { key: 5, name: 'Epic', value: 'epic' };
const template = { _id: 't1', TemplateName: 'Engineering', taskTypes: [{ ...epic, statusShape: 'circle' }] };

const openEditor = (statusShape, width = 1280) => mount(ProjectSettingSidebar, {
    props: {
        sidebarTitle: 'taskType',
        projectData: { _id: 'p1', TaskTypeTemplateId: template._id, taskTypeCounts: [{ ...epic, statusShape }] },
    },
    global: {
        provide: { $clientWidth: ref(width) },
        plugins: [createStore({
            getters: {
                'settings/taskType': () => [template],
                'settings/projectTaskType': () => [template],
            },
            mutations: { 'projectData/projectLocalUpdate': () => {} },
        })],
        stubs: {
            Sidebar: { template: '<div><slot name="head-right" /><slot name="body" /></div>' },
            ConfirmationsInTask: true,
            ConfirmationsTemplate: true,
        },
    },
});

describe('the project task type status shape', () => {
    it.each([
        ['diamond', 'circle'],
        ['circle', 'diamond'],
    ])('loads %s from the project and saves %s without writing to its template', async (stored, chosen) => {
        const editor = openEditor(stored);
        await flushPromises();
        const shape = editor.get('select');
        expect(shape.element.value).toBe(stored);

        await shape.setValue(chosen);
        const submit = editor.findAll('button').find((button) => button.text() === 'Projects.submit');
        await submit.trigger('click');
        await flushPromises();

        expect(apiRequest.mock.calls.filter(([method]) => method === 'put')).toEqual([
            ['put', expect.stringMatching(/\/p1$/), {
                updateObject: { taskTypeCounts: [{ ...epic, statusShape: chosen }], TaskTypeTemplateId: template._id },
            }],
        ]);
        expect(template.taskTypes[0].statusShape).toBe('circle');
        editor.unmount();
    });

    it('keeps the project override when opening its linked template on mobile', async () => {
        const editor = openEditor('diamond', 390);
        await flushPromises();
        await editor.get('.templated_name.is-selected').trigger('click');
        expect(editor.get('select').element.value).toBe('diamond');
        editor.unmount();
    });
});
