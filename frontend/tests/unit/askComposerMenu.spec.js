import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));

import AskComposerMenu from '@/views/Ai/AskComposerMenu.vue';

const items = Array.from({ length: 12 }, (_, n) => ({ kind: 'skill', id: `s${n}`, title: `Skill ${n}` }));
const mountMenu = () => mount(AskComposerMenu, { props: { id: 'm', kind: 'skill', items, active: 0 }, attachTo: document.body });

const place = (element, top, bottom) => { element.getBoundingClientRect = () => ({ top, bottom }); };

describe('the @ and / menu', () => {
    it('keeps the question box focused when its scrollbar or an empty part is pressed', () => {
        const wrapper = mountMenu();
        const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        wrapper.element.dispatchEvent(press);
        expect(press.defaultPrevented).toBe(true);
        wrapper.unmount();
    });

    it('scrolls the row the arrow keys reach into view, and back to the top for the first one', async () => {
        const wrapper = mountMenu();
        place(wrapper.element, 0, 100);
        const rows = wrapper.findAll('[data-test="ask-menu-item"]');
        rows.forEach((row, n) => place(row.element, n * 30, n * 30 + 30));
        await wrapper.setProps({ active: 5 });
        await flushPromises();
        expect(wrapper.element.scrollTop).toBe(80);
        await wrapper.setProps({ active: 0 });
        await flushPromises();
        expect(wrapper.element.scrollTop).toBe(0);
        wrapper.unmount();
    });
});
