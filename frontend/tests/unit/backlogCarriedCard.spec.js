import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { ref } from 'vue';

vi.mock('vuedraggable', () => ({ default: { name: 'Draggable', template: '<ul></ul>' } }));
vi.mock('@/components/molecules/Epics/projectEpics', () => ({ useProjectEpics: () => ({ byId: ref(new Map()) }) }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { template: '<i></i>' } }));
vi.mock('@/views/Projects/components/taskMenu/TaskMenuPopup.vue', () => ({ default: { template: '<i></i>' } }));
vi.mock('@/views/Projects/BacklogView/PlanRow.vue', () => ({ default: { template: '<li></li>' } }));

import PlanTasks from '@/views/Projects/BacklogView/PlanTasks.vue';

let wrapper;
let card;
const item = { getBoundingClientRect: () => ({ left: 550, top: 300, width: 670, height: 61 }) };
const start = (originalEvent) => wrapper.findComponent({ name: 'Draggable' }).vm.$emit('start', { item, originalEvent });

beforeEach(() => {
    card = document.createElement('li');
    card.className = 'pr sortable-fallback';
    document.body.append(card);
    wrapper = mount(PlanTasks, {
        props: { sectionId: 'b', page: { loaded: true, items: [] }, projectData: {}, canMove: true, ticked: { has: () => false, list: ref([]) } },
        global: { mocks: { $t: (key) => key } },
    });
});
afterEach(() => { wrapper.unmount(); card.remove(); });

describe('the card carried while dragging', () => {
    it('comes to the pointer when the row is held by its middle', () => {
        start({ clientX: 885, clientY: 340 });
        expect(card.style.marginLeft).toBe('319px');
        expect(card.style.marginTop).toBe('22px');
        expect(wrapper.emitted('drag')).toEqual([[true]]);
    });

    it('stays inside the row when it is held by its edge', () => {
        start({ clientX: 553, clientY: 305 });
        expect(card.style.marginLeft).toBe('0px');
    });

    it('comes to a finger too', () => {
        start({ touches: [{ clientX: 700, clientY: 330 }] });
        expect(card.style.marginLeft).toBe('134px');
    });
});
