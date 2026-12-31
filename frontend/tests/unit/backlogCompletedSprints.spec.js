import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { ref } from 'vue';

const { getters } = vi.hoisted(() => ({ getters: {} }));
vi.mock('vuex', () => ({ useStore: () => ({ getters }) }));
vi.mock('@/components/molecules/ListMenu/ListMenu.vue', () => ({ default: { name: 'ListMenu', render: () => null } }));

import { enText } from '../helpers/enText';
import CompletedSprints from '@/views/Projects/BacklogView/CompletedSprints.vue';

const sprint = (_id, name, extra = {}) => ({ _id, name, isScrum: true, state: 'closed', deletedStatusKey: 2, closeReport: { at: `2026-12-0${_id.slice(1)}`, done: { tasks: 2, points: 5 } }, ...extra });
const open = (sprints, roleType = 3, props = {}) => {
    getters['projectData/sprints'] = { p1: sprints };
    getters['settings/companyUserDetail'] = { roleType };
    return mount(CompletedSprints, {
        props: { projectData: { _id: 'p1' }, ...props },
        global: { mocks: { $t: enText }, provide: { $companyId: ref('c1'), $userId: ref('u1') }, stubs: { ShellIcon: true, ListMenu: true, SprintStateChip: true, RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' } } },
    });
};
const names = (wrapper) => wrapper.findAll('.bcs__name').map((link) => link.text());

beforeEach(() => { Object.keys(getters).forEach((key) => delete getters[key]); });

describe('completed sprints on the planning screen', () => {
    it('are folded, newest first, whether archived or not', async () => {
        const wrapper = open([sprint('s1', 'Sprint 1'), sprint('s3', 'Sprint 3'), sprint('s2', 'Sprint 2', { deletedStatusKey: 0 })]);
        expect(names(wrapper)).toEqual([]);
        await wrapper.find('.bcs__fold').trigger('click');
        expect(names(wrapper)).toEqual(['Sprint 3', 'Sprint 2', 'Sprint 1']);
        expect(wrapper.find('.bcs__row').text()).toContain('2 tasks done · 5 points');
    });

    it('open the page of the sprint, in its folder when it has one', async () => {
        const wrapper = open([sprint('s1', 'Sprint 1', { folderId: 'f1' })]);
        await wrapper.find('.bcs__fold').trigger('click');
        expect(JSON.parse(wrapper.find('.bcs__name').attributes('data-to'))).toEqual({ name: 'ProjectFolderSprint', params: { cid: 'c1', id: 'p1', folderId: 'f1', sprintId: 's1' }, query: { tab: 'ProjectListView' } });
    });

    it('leave out what is still open, deleted, or private to others', async () => {
        const list = [sprint('s1', 'Running', { state: 'active' }), sprint('s2', 'Deleted', { deletedStatusKey: 1 }), sprint('s3', 'Theirs', { private: true, AssigneeUserId: ['u2'] })];
        expect(open(list).find('.bcs').exists()).toBe(false);
        const owner = open(list, 1);
        await owner.find('.bcs__fold').trigger('click');
        expect(names(owner)).toEqual(['Theirs']);
    });

    it('say how many tasks were left open, and send them to the backlog when that is allowed', async () => {
        const leftOpen = [{ sprintId: 's1', tasks: 2, taskIds: ['t1', 't2'] }];
        const list = [sprint('s1', 'Sprint 1'), sprint('s2', 'Sprint 2')];
        const wrapper = open(list, 3, { leftOpen, canMove: true });
        expect(wrapper.find('.bcs__fold').text()).toContain('2 open tasks');
        await wrapper.find('.bcs__fold').trigger('click');
        expect(wrapper.findAll('.bcs__row button')).toHaveLength(1);
        await wrapper.find('.bcs__row button').trigger('click');
        expect(wrapper.emitted('bring-back')).toEqual([[['t1', 't2']]]);

        const reader = open(list, 3, { leftOpen });
        await reader.find('.bcs__fold').trigger('click');
        expect(reader.find('.bcs__row button').exists()).toBe(false);
        expect(reader.text()).toContain('2 open tasks');
    });
});
