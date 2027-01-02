import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

vi.mock('@/services', () => ({
    apiRequest: vi.fn(async () => ({ data: {} })),
    apiRequestWithoutCompnay: vi.fn(async () => ({ data: {} })),
    apiRequestWithoutSecure: vi.fn(async () => ({ data: { status: true, data: { installed: true } } })),
}));

const nameIs = (store, productName) => store.commit('brandSettingTab/mutateBrandSettings', { data: { productName } });

describe('the page title', () => {
    let router;
    let store;

    beforeEach(async () => {
        ({ default: store } = await import('@/store'));
        ({ default: router } = await import('@/router'));
        nameIs(store, undefined);
    });

    it('starts with the product name once the server has sent it, and follows a new one', async () => {
        await router.push({ name: 'Log-in' });
        const bare = document.title;
        expect(bare).not.toBe('');
        expect(bare).not.toContain('|');

        nameIs(store, 'Acme');
        await nextTick();
        expect(document.title).toBe(`Acme | ${bare}`);

        nameIs(store, 'Acme Work');
        await nextTick();
        expect(document.title).toBe(`Acme Work | ${bare}`);
    });
});
