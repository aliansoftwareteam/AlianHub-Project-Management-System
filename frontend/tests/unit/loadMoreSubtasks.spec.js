import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import en from '@/locales/en';
import LoadMoreSubtasks from '@/components/atom/LoadMoreSubtasks/LoadMoreSubtasks.vue';

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } });
const button = (load, onError) => mount(LoadMoreSubtasks, { props: { left: 7, load }, global: { plugins: [i18n], mocks: { $t: (...args) => i18n.global.t(...args) }, config: { errorHandler: onError } } });

describe('the button that reads more subtasks', () => {
    it('names the number left, and asks once however often it is pressed while reading', async () => {
        let done;
        const load = vi.fn(() => new Promise((resolve) => { done = resolve; }));
        const wrapper = button(load);
        expect(wrapper.text()).toBe('Load more (7 left)');

        await wrapper.trigger('click');
        expect(wrapper.attributes('disabled')).toBeDefined();
        expect(wrapper.text()).not.toContain('7 left');
        await wrapper.trigger('click');
        expect(load).toHaveBeenCalledTimes(1);

        done();
        await flushPromises();
        expect(wrapper.attributes('disabled')).toBeUndefined();
    });

    it('can be pressed again after a read that failed', async () => {
        const wrapper = button(vi.fn(() => Promise.reject(new Error('offline'))), () => {});
        await wrapper.trigger('click');
        await flushPromises();
        expect(wrapper.text()).toBe('Load more (7 left)');
        expect(wrapper.attributes('disabled')).toBeUndefined();
    });
});
