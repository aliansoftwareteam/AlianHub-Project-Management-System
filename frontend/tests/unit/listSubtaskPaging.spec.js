/* A List row with more subtasks than it opens with: the real store and loader, and only the HTTP layer a stand-in. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { defineComponent, h, ref } from 'vue';

vi.mock('@/services', async () => ({ apiRequest: (await import('../fakeTaskServer')).apiRequest }));
vi.mock('@/utils/TaskOperations', () => ({ default: {} }));
vi.mock('vue-router', () => ({
    useRouter: () => ({ push: vi.fn(), resolve: () => ({ href: '#' }) }),
    useRoute: () => ({ params: {}, query: {}, name: 'ProjectSprint' })
}));
vi.mock('@/views/Projects/ListView/useProjectAgentActivity.js', () => ({
    useProjectAgentActivity: () => ({ runFor: () => null, proposalFor: () => null, load: () => {} })
}));
vi.mock('@/views/Projects/ListView/useListDragDrop.js', () => ({ useListDragDrop: () => ({ applyDrag: vi.fn() }) }));

import '@/services';
import en from '@/locales/en';
import Store from '@/store/index';
import ListGroup from '@/views/Projects/ListView/ListGroup.vue';
import { childReads, resetServer } from '../fakeTaskServer';
import { PROJECT, SPRINT, TODO_GROUP, readGroup, seedStore, withManySubtasks } from '../threeLevelTasks';

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
config.global.plugins = [i18n];

const RowStub = defineComponent({
    name: 'ListRow',
    props: { data: Object, isSub: Boolean },
    emits: ['toggle-subtasks'],
    setup: (props, { emit }) => () => h('div', { class: props.isSub ? 'row-sub' : 'row', 'data-id': props.data._id, onClick: () => emit('toggle-subtasks') })
});
const DraggableStub = defineComponent({
    name: 'DraggableStub',
    props: ['list'],
    setup: (props, { slots }) => () => h('div', props.list.map((element) => slots.item({ element })))
});

let wrapper;
const showArchived = ref(false);
const subRows = () => wrapper.findAll('.row-sub');
const more = () => wrapper.find('.lv2__more--sub button');
const toggle = async (id) => {
    await wrapper.find(`.row[data-id="${id}"]`).trigger('click');
    await flushPromises();
};

beforeEach(async () => {
    showArchived.value = false;
    resetServer(withManySubtasks(112));
    seedStore(Store);
    await readGroup(Store);
    wrapper = mount(ListGroup, {
        props: { item: TODO_GROUP, sprint: { id: SPRINT }, project: PROJECT, groupType: 0 },
        global: {
            plugins: [Store],
            mocks: { $t: (...args) => i18n.global.t(...args) },
            provide: { selectedProject: ref(PROJECT), $userId: ref('u1'), $companyId: ref('c1'), searchedTask: ref(false), showArchived, taskCollapsed: ref(true) },
            stubs: { ListRow: RowStub, draggable: DraggableStub, CreateTask: true }
        }
    });
    await flushPromises();
});
afterEach(() => wrapper?.unmount());

describe('a List row with more subtasks than it opens with', () => {
    it('opens with one page and the number left, and reads the rest from the button', async () => {
        await toggle('t2');
        expect(subRows()).toHaveLength(35);
        expect(more().text()).toBe('Load more (77 left)');
        expect(childReads('t2')).toHaveLength(1);

        await more().trigger('click');
        await flushPromises();
        expect(subRows()).toHaveLength(112);
        expect(more().exists()).toBe(false);
        expect(childReads('t2')).toHaveLength(2);
    });

    it('shows the button only while the row is open, and reopening reads nothing again', async () => {
        await toggle('t2');
        await toggle('t2');
        expect(more().exists()).toBe(false);
        await toggle('t2');
        expect(more().text()).toBe('Load more (77 left)');
        expect(childReads('t2')).toHaveLength(1);
    });

    it('offers none for a task whose subtasks all fit, or in the archived view', async () => {
        await toggle('t1');
        expect(subRows()).toHaveLength(2);
        expect(more().exists()).toBe(false);

        await toggle('t2');
        showArchived.value = true;
        await flushPromises();
        expect(more().exists()).toBe(false);
    });
});
