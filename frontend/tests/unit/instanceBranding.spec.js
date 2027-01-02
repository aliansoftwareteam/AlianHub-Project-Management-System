import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const { get, upload, del, success } = vi.hoisted(() => ({ get: vi.fn(), upload: vi.fn(), del: vi.fn(), success: vi.fn() }));

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k) => k }) }));
vi.mock('vue-toast-notification', () => ({ useToast: () => ({ success }) }));
vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));
vi.mock('@/views/Settings/Instance/useInstanceApi', () => ({
    useInstanceApi: () => ({ get, upload, del, message: (e) => e.message, env: { INSTANCE_BRANDING: '/b' } }),
}));

import InstanceBranding from '@/views/Settings/Instance/InstanceBranding.vue';

const AT = '2026-12-31T10:00:00.000Z';
const branding = (logo, icon) => ({ logo: { uploadedAt: logo }, icon: { uploadedAt: icon } });
const file = new File(['x'], 'brand.png', { type: 'image/png' });

const open = async () => {
    const wrapper = mount(InstanceBranding, { attachTo: document.body, global: { mocks: { $t: (k) => k } } });
    await flushPromises();
    return wrapper;
};
const row = (wrapper, slot) => wrapper.find(`[data-test="instance-brand-${slot}"]`);
const buttons = (wrapper, slot) => row(wrapper, slot).findAll('button').map((button) => button.text());
const choose = async (wrapper, slot) => {
    const input = row(wrapper, slot).find('input[type="file"]');
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true });
    await input.trigger('change');
    await flushPromises();
};

describe('the logo and icon in the instance settings', () => {
    beforeEach(() => {
        [get, upload, del, success].forEach((mock) => mock.mockReset());
        get.mockResolvedValue(branding(null, AT));
    });

    it('offers the way back only for a picture that was uploaded', async () => {
        const wrapper = await open();
        expect(get).toHaveBeenCalledWith('/b');
        expect(buttons(wrapper, 'logo')).toEqual(['Instance.brand_choose']);
        expect(buttons(wrapper, 'icon')).toEqual(['Instance.brand_replace', 'Instance.brand_reset']);
    });

    it('uploads the chosen picture and shows the new one', async () => {
        upload.mockResolvedValue(branding(AT, AT));
        const wrapper = await open();
        const before = row(wrapper, 'logo').find('img').attributes('src');
        await choose(wrapper, 'logo');
        expect(upload).toHaveBeenCalledWith('/b/logo', file);
        expect(row(wrapper, 'logo').find('img').attributes('src')).not.toBe(before);
        expect(buttons(wrapper, 'logo')).toEqual(['Instance.brand_replace', 'Instance.brand_reset']);
        expect(success).toHaveBeenCalledWith('Instance.brand_saved');
    });

    it('goes back to the default', async () => {
        del.mockResolvedValue(branding(null, null));
        const wrapper = await open();
        await row(wrapper, 'icon').findAll('button')[1].trigger('click');
        await flushPromises();
        expect(del).toHaveBeenCalledWith('/b/icon');
        expect(buttons(wrapper, 'icon')).toEqual(['Instance.brand_choose']);
        expect(document.activeElement).toBe(row(wrapper, 'icon').find('button').element);
    });

    it('says which picture each button is for', async () => {
        const wrapper = await open();
        for (const slot of ['logo', 'icon']) {
            for (const button of row(wrapper, slot).findAll('button')) {
                expect(row(wrapper, slot).find(`#${button.attributes('aria-describedby')}`).text()).toBe(`Instance.brand_${slot}`);
            }
        }
    });

    it('says why a picture was refused and lets another be chosen', async () => {
        upload.mockRejectedValue(new Error('Choose a PNG, JPG or WebP picture.'));
        const wrapper = await open();
        await choose(wrapper, 'logo');
        expect(wrapper.find('[role="alert"]').text()).toBe('Choose a PNG, JPG or WebP picture.');
        expect(row(wrapper, 'logo').find('button').attributes('disabled')).toBeUndefined();
        expect(success).not.toHaveBeenCalled();
    });
});
