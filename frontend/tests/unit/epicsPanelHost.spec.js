import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';

vi.mock('@/components/molecules/Epics/EpicsSidePanel.vue', () => ({
    __esModule: true,
    default: defineComponent({
        name: 'EpicsSidePanel',
        props: { chosen: { type: String, default: '' } },
        emits: ['close'],
        setup(props, { emit }) { return () => h('aside', { class: 'esp', 'data-chosen': props.chosen, onClick: () => emit('close') }); },
    }),
}));

import EpicsPanelHost from '@/components/molecules/Epics/EpicsPanelHost.vue';

describe('EpicsPanelHost', () => {
    it('opens and closes the panel without the page around it rendering again', async () => {
        const open = ref(false);
        const closed = vi.fn();
        let pageRenders = 0;
        const Page = defineComponent({
            setup() {
                const isShown = () => open.value;
                return () => { pageRenders += 1; return h('div', [h(EpicsPanelHost, { shown: isShown, chosen: 'e1', onClose: closed })]); };
            },
        });
        const wrapper = mount(Page);
        expect(wrapper.find('aside.esp').exists()).toBe(false);

        open.value = true;
        await nextTick();
        await flushPromises();
        expect(wrapper.find('aside.esp').attributes('data-chosen')).toBe('e1');
        await wrapper.find('aside.esp').trigger('click');
        expect(closed).toHaveBeenCalledTimes(1);

        open.value = false;
        await nextTick();
        expect(wrapper.find('aside.esp').exists()).toBe(false);
        expect(pageRenders).toBe(1);
    });
});
