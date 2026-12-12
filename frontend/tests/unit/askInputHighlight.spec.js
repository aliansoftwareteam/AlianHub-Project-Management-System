import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';

vi.mock('@/services', () => ({ apiRequest: vi.fn() }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/components/organisms/MainChat/MainChatRecorder.vue', () => ({ default: { name: 'MainChatRecorder', render: () => null } }));

import AskComposer from '@/views/Ai/AskComposer.vue';

const composerWith = (chips) => ({
    skill: ref(null), chips: ref(chips), menu: reactive({ kind: '' }), activeId: ref(''),
    onInput: vi.fn(), onKeydown: () => false, close: vi.fn(), removeChip: vi.fn(), clearSkill: vi.fn()
});

const mountBox = (composer) => mount(AskComposer, { props: { composer, question: '' }, global: { stubs: { RouterLink: true } } });

describe('a name typed in the question box', () => {
    it('is highlighted as it is typed, with the rest of the text kept as it is', async () => {
        const composer = composerWith([{ kind: 'connector', id: 'notion', title: 'Notion' }]);
        const wrapper = mountBox(composer);
        await wrapper.find('#land-q').setValue('add a page in notion today');
        await flushPromises();
        const mirror = wrapper.find('[data-test="ask-input-mirror"]');
        expect(mirror.findAll('.ask-input__named').map((n) => n.text())).toEqual(['notion']);
        expect(mirror.text().replace(/\u200b/g, '')).toBe('add a page in notion today');
        expect(wrapper.find('.ask-input').classes()).toContain('is-marked');
        expect(composer.onInput).toHaveBeenCalled();
    });

    it('leaves the box as an ordinary one when nothing in it is named', async () => {
        const wrapper = mountBox(composerWith([]));
        await wrapper.find('#land-q').setValue('add a page in notion');
        expect(wrapper.find('[data-test="ask-input-mirror"]').exists()).toBe(false);
        expect(wrapper.find('.ask-input').classes()).not.toContain('is-marked');
    });
});
