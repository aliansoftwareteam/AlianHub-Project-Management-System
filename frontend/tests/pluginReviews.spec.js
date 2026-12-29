import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';

const apiRequest = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };

vi.mock('@/services', () => ({ apiRequest: (...args) => apiRequest(...args) }));
vi.mock('vue-toast-notification', () => ({ useToast: () => toast }));
vi.mock('@/composable', () => ({ useGetterFunctions: () => ({ getUser: (id) => ({ Employee_Name: `Person ${id}`, Employee_profileImageURL: '' }) }) }));

import PluginReviews from '@/views/Marketplace/PluginReviews.vue';
import RatingStars from '@/views/Marketplace/RatingStars.vue';
import PluginReviewItem from '@/views/Marketplace/PluginReviewItem.vue';
import { LOCALES } from '@/views/Settings/Language/localePrefs';

const URL = '/api/v2/plugins/board/reviews';
const stubs = { UserProfile: true, CardSkeleton: true, EmptyState: { props: ['title', 'actionLabel'], template: '<div class="empty" @click="$emit(\'action\')">{{ title }}</div>' } };
const answer = (overrides = {}) => ({
    average: 4.5, count: 2, distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 }, canReview: true, shared: true, company: [], others: [], page: 1, hasMore: false, storeFailed: false, ...overrides,
});
const own = (overrides = {}) => ({ id: 'r1', userId: 'u1', mine: true, rating: 4, text: 'Good', version: '1.0.0', updatedAt: '2026-12-20T00:00:00.000Z', reply: null, ...overrides });
const other = (id, overrides = {}) => ({ id, rating: 5, text: `Review ${id}`, version: '1.0.0', updatedAt: '2026-12-01T00:00:00.000Z', reply: null, ...overrides });

const serve = (...pages) => {
    let at = 0;
    apiRequest.mockImplementation(async (method) => (method === 'get' ? { data: { data: pages[Math.min(at++, pages.length - 1)] } } : { data: { data: {} } }));
};
const mountReviews = async (props = {}) => {
    const wrapper = mount(PluginReviews, { props: { pluginId: 'board', developer: 'Board Makers', installed: true, ...props }, global: { stubs } });
    await flushPromises();
    return wrapper;
};
const find = (wrapper, name) => wrapper.find(`[data-test="${name}"]`);

beforeEach(() => {
    apiRequest.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
});

describe('PluginReviews', () => {
    it('names people of this company and nobody from another', async () => {
        serve(answer({ company: [own({ mine: false, userId: 'u7' })], others: [other('s2', { reply: { text: 'Thank you', at: '' } })] }));
        const wrapper = await mountReviews();
        expect(find(wrapper, 'prv-company').text()).toContain('Person u7');
        expect(find(wrapper, 'prv-others').text()).toContain('Marketplace.review_someone');
        expect(find(wrapper, 'prv-others').find('[data-test="review-reply"]').text()).toContain('Thank you');
    });

    it('posts a rating with its text and reads the reviews again', async () => {
        serve(answer(), answer({ count: 3, average: 4.7, company: [own({ rating: 5 })] }));
        const wrapper = await mountReviews();
        expect(find(wrapper, 'prv-save').attributes('disabled')).toBeDefined();
        await wrapper.find('[data-test="rating-input-5"]').trigger('change');
        await find(wrapper, 'prv-text').setValue('  Love it ');
        await find(wrapper, 'prv-form').trigger('submit');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('put', URL, { rating: 5, text: 'Love it' });
        expect(find(wrapper, 'prv-form').exists()).toBe(false);
        expect(wrapper.emitted('rated')).toEqual([[{ average: 4.7, count: 3 }]]);
    });

    it('edits and deletes the person\'s own review', async () => {
        serve(answer({ company: [own()] }));
        const wrapper = await mountReviews();
        expect(find(wrapper, 'prv-form').exists()).toBe(false);
        await find(wrapper, 'prv-edit').trigger('click');
        expect(find(wrapper, 'prv-text').element.value).toBe('Good');
        expect(wrapper.find('[data-test="rating-input-4"]').element.checked).toBe(true);
        await find(wrapper, 'prv-form').trigger('submit');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('put', URL, { rating: 4, text: 'Good' });
        await find(wrapper, 'prv-delete').trigger('click');
        await flushPromises();
        expect(apiRequest).toHaveBeenCalledWith('delete', URL);
    });

    it('keeps what was written when it could not be saved', async () => {
        apiRequest.mockImplementation(async (method) => {
            if (method === 'get') return { data: { data: answer() } };
            throw { response: { data: { statusText: 'Not now' } } };
        });
        const wrapper = await mountReviews();
        await wrapper.find('[data-test="rating-input-2"]').trigger('change');
        await find(wrapper, 'prv-text').setValue('Slow');
        await find(wrapper, 'prv-form').trigger('submit');
        await flushPromises();
        expect(toast.error).toHaveBeenCalledWith('Not now', expect.anything());
        expect(find(wrapper, 'prv-text').element.value).toBe('Slow');
    });

    it('adds the next page and the reply it brings to one of our own', async () => {
        serve(
            answer({ company: [own()], others: [other('s2')], hasMore: true }),
            answer({ company: [own({ reply: { text: 'Fixed', at: '' } })], others: [other('s2'), other('s3')], page: 2 }),
        );
        const wrapper = await mountReviews();
        await find(wrapper, 'prv-more').trigger('click');
        await flushPromises();
        expect(apiRequest).toHaveBeenLastCalledWith('get', `${URL}?page=2`);
        expect(find(wrapper, 'prv-others').findAll('[data-test="review"]')).toHaveLength(2);
        expect(find(wrapper, 'prv-company').text()).toContain('Fixed');
        expect(find(wrapper, 'prv-more').exists()).toBe(false);
    });

    it('tells a company without the app to install it, and says when the store did not answer', async () => {
        serve(answer({ count: 0, canReview: false, storeFailed: true }));
        const wrapper = await mountReviews({ installed: false });
        expect(find(wrapper, 'prv-install-first').exists()).toBe(true);
        expect(find(wrapper, 'prv-form').exists()).toBe(false);
        expect(find(wrapper, 'prv-none').exists()).toBe(true);
        expect(find(wrapper, 'prv-store-failed').exists()).toBe(true);
    });

    it('offers to try again when the reviews could not be read', async () => {
        apiRequest.mockRejectedValueOnce(new Error('offline'));
        const wrapper = await mountReviews();
        serve(answer());
        await wrapper.find('.empty').trigger('click');
        await flushPromises();
        expect(find(wrapper, 'prv-summary').exists()).toBe(true);
    });
});

const inLanguage = (code) => createI18n({ legacy: false, locale: code, messages: { [code]: {} }, missingWarn: false, fallbackWarn: false });

describe('numbers and dates in the languages whose code is not a language tag', () => {
    it.each(LOCALES.map(({ code }) => code))('%s draws a rating and a review', (code) => {
        const plugins = [inLanguage(code)];
        expect(mount(RatingStars, { props: { average: 4.5, count: 12 }, global: { plugins } }).find('.rst__text').text()).toContain('(');
        const item = mount(PluginReviewItem, { props: { review: other('s1') }, global: { plugins, stubs } });
        expect(item.find('.rvi__meta').text()).toContain('v1.0.0');
    });

    it('writes a Brazilian average with a comma', () => {
        const wrapper = mount(RatingStars, { props: { average: 4.5, count: 1200 }, global: { plugins: [inLanguage('ptBr')] } });
        expect(wrapper.text()).toBe('4,5 (1.200)');
    });
});

describe('RatingStars', () => {
    it('fills the stars to the average and reads as one label', () => {
        const wrapper = mount(RatingStars, { props: { average: 4.5, count: 12 } });
        expect(wrapper.find('.rst__fill').attributes('style')).toContain('90%');
        expect(wrapper.text()).toBe('4.5 (12)');
        expect(wrapper.attributes()).toMatchObject({ role: 'img', 'aria-label': 'Marketplace.rating_average' });
    });
});
