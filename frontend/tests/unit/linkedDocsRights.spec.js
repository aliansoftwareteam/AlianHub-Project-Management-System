import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const { apiRequest, rights } = vi.hoisted(() => ({ apiRequest: vi.fn(), rights: { writes: true, asked: null } }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/components/molecules/Pages/useDocRights', async () => {
    const { computed } = await import('vue');
    return { useDocRights: (project) => { rights.asked = project(); return { writesDocs: computed(() => rights.writes) }; } };
});

import LinkedDocs from '@/components/molecules/Pages/LinkedDocs.vue';

const PROJECT = { _id: 'p1' };
const DOCS = [{ _id: 'd1', title: 'Plan' }, { _id: 'd2', title: 'Shared to edit', sharedWithMe: 'editor' }, { _id: 'd3', title: 'Shared to read', sharedWithMe: 'viewer' }];

let wrapper;
const open = async (writes) => {
    rights.writes = writes;
    apiRequest.mockResolvedValue({ data: { status: true, data: DOCS } });
    wrapper = mount(LinkedDocs, { props: { task: { _id: 't1', ProjectID: 'p1' }, projectData: PROJECT } });
    await flushPromises();
};
const headButtons = () => wrapper.findAll('.linked-docs__actions button').map((button) => button.text());
const removable = () => wrapper.findAll('.linked-docs__row').filter((row) => row.find('.linked-docs__remove').exists()).map((row) => row.find('.linked-docs__name').text());

afterEach(() => wrapper?.unmount());

describe('the docs linked to a task', () => {
    it('can be added to and unlinked by a person who writes docs in the project', async () => {
        await open(true);
        expect(rights.asked).toEqual(PROJECT);
        expect(headButtons()).toEqual(['+ Projects.add_page', '+ Projects.task_link_doc']);
        expect(removable()).toEqual(['Plan', 'Shared to edit', 'Shared to read']);
    });

    it('are listed for a reader, who can unlink only a doc shared with them to edit', async () => {
        await open(false);
        expect(wrapper.findAll('.linked-docs__name').map((name) => name.text())).toEqual(DOCS.map((doc) => doc.title));
        expect(headButtons()).toEqual([]);
        expect(removable()).toEqual(['Shared to edit']);
    });
});
