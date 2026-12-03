import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';

vi.mock('@/services', () => ({ apiRequest: vi.fn() }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/components/organisms/MainChat/MainChatRecorder.vue', () => ({ default: { name: 'MainChatRecorder', render: () => null } }));

import AskComposer from '@/views/Ai/AskComposer.vue';

const composer = () => ({
    skill: ref(null), chips: ref([]), menu: reactive({ kind: '' }), activeId: ref(''),
    onInput: vi.fn(), onKeydown: () => false, close: vi.fn(), removeChip: vi.fn(), clearSkill: vi.fn()
});
const PROJECTS = [{ id: 'p1', name: 'Quality' }];
const screenCanHover = (yes) => { window.matchMedia = vi.fn(() => ({ matches: yes })); };
const pointer = (type, pointerType) => Object.assign(new Event(type), { pointerType });
const mountBox = () => mount(AskComposer, { props: { composer: composer(), projects: PROJECTS }, attachTo: document.body, global: { stubs: { RouterLink: true } } });
const addOpen = (wrapper) => wrapper.find('.ask-composer__add').element.style.display !== 'none';
const enter = async (wrapper, selector, pointerType) => {
    wrapper.find(selector).element.dispatchEvent(pointer('pointerenter', pointerType));
    await wrapper.vm.$nextTick();
};

afterEach(() => { document.body.innerHTML = ''; });

describe('hover on the + list and the project list', () => {
    it('opens both with a mouse on a computer or laptop', async () => {
        screenCanHover(true);
        const wrapper = mountBox();
        await enter(wrapper, '.land__pop-wrap', 'mouse');
        expect(addOpen(wrapper)).toBe(true);
        await enter(wrapper, '.ask-composer__sub', 'mouse');
        expect(wrapper.find('.ask-composer__projects').exists()).toBe(true);
        wrapper.unmount();
    });

    it.each([['a finger', 'touch', true], ['a pen', 'pen', true], ['a mouse on a screen that cannot hover', 'mouse', false]])('opens nothing for %s; a tap opens it', async (_who, pointerType, hover) => {
        screenCanHover(hover);
        const wrapper = mountBox();
        await enter(wrapper, '.land__pop-wrap', pointerType);
        expect(addOpen(wrapper)).toBe(false);
        await wrapper.find('[data-test="ask-add"]').trigger('click');
        expect(addOpen(wrapper)).toBe(true);
        await enter(wrapper, '.ask-composer__sub', pointerType);
        expect(wrapper.find('.ask-composer__projects').exists()).toBe(false);
        await wrapper.find('[data-test="ask-scope-open"]').trigger('click');
        expect(wrapper.find('.ask-composer__projects').exists()).toBe(true);
        wrapper.unmount();
    });

    it('opens the Model list with a mouse, and not with a finger, where a tap opens it', async () => {
        screenCanHover(true);
        const wrapper = mountBox();
        const modelWrap = wrapper.find('[data-test="ask-model"]').element.parentElement;
        modelWrap.dispatchEvent(pointer('pointerenter', 'touch'));
        await wrapper.vm.$nextTick();
        expect(wrapper.find('[data-test="ask-model"]').attributes('aria-expanded')).toBe('false');
        modelWrap.dispatchEvent(pointer('pointerenter', 'mouse'));
        await wrapper.vm.$nextTick();
        expect(wrapper.find('[data-test="ask-model"]').attributes('aria-expanded')).toBe('true');
        wrapper.unmount();
    });
});

describe('the mode picker a phone shows', () => {
    it('lists the three modes, marks the chosen one and changes the mode', async () => {
        const wrapper = mountBox();
        await wrapper.find('[data-test="ask-mode-pick"]').trigger('click');
        expect(wrapper.findAll('[role="menuitemradio"][data-test^="ask-mode-pick-"]').map((b) => b.attributes('aria-checked'))).toEqual(['true', 'false', 'false']);
        await wrapper.find('[data-test="ask-mode-pick-plan"]').trigger('click');
        expect(wrapper.emitted('update:mode')).toEqual([['plan']]);
        expect(wrapper.find('[data-test="ask-mode-pick-plan"]').exists()).toBe(false);
        wrapper.unmount();
    });
});
