import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import PluginSettingsForm from '@/views/Marketplace/PluginSettingsForm.vue';

const FIELDS = [
    { key: 'title', type: 'text', label: 'Title', required: true, pattern: '[A-Z][a-z]+', help: 'Starts with a capital.' },
    { key: 'limit', type: 'number', label: 'Limit', min: 1, max: 10, default: 5 },
    { key: 'compact', type: 'boolean', label: 'Compact', default: false },
    { key: 'view', type: 'select', label: 'View', options: ['board', { value: 'list', label: 'List view' }] },
    { key: 'tags', type: 'multiselect', label: 'Tags', options: ['a', 'b'] },
    { key: 'accent', type: 'color', label: 'Accent', default: '#3366ff' },
];

const plugin = (config = {}) => ({ pluginId: 'demo', settingsPanel: { label: 'Demo', fields: FIELDS }, config });
const field = (wrapper, key) => wrapper.find(`[data-field="${key}"]`);
const submit = async (wrapper) => { await wrapper.find('form').trigger('submit'); };

describe('PluginSettingsForm', () => {
    it('draws one control per field type, from saved values over defaults', () => {
        const wrapper = mount(PluginSettingsForm, { props: { plugin: plugin({ title: 'Hello', compact: true }) } });
        expect(field(wrapper, 'title').find('input').element.value).toBe('Hello');
        expect(field(wrapper, 'title').text()).toContain('Starts with a capital.');
        expect(field(wrapper, 'limit').find('input[type="number"]').element.value).toBe('5');
        expect(field(wrapper, 'compact').find('[role="switch"]').attributes('aria-checked')).toBe('true');
        expect(field(wrapper, 'view').findAll('option').map((o) => o.text())).toEqual(['—', 'board', 'List view']);
        expect(field(wrapper, 'tags').findAll('input[type="checkbox"]')).toHaveLength(2);
        expect(field(wrapper, 'accent').find('input[type="color"]').element.value).toBe('#3366ff');
    });

    it('saves typed values: a toggle as a boolean, a number as a number, choices as their values', async () => {
        const wrapper = mount(PluginSettingsForm, { props: { plugin: plugin({ title: 'Hello' }) } });
        await field(wrapper, 'compact').find('[role="switch"]').trigger('click');
        await field(wrapper, 'limit').find('input').setValue('7');
        const select = field(wrapper, 'view').find('select');
        select.element.selectedIndex = 2;
        await select.trigger('change');
        await field(wrapper, 'tags').findAll('input')[1].setValue(true);
        await field(wrapper, 'accent').find('input[type="text"]').setValue('#00aa00');
        await submit(wrapper);
        expect(wrapper.emitted('save')[0][0]).toEqual({ title: 'Hello', limit: 7, compact: true, view: 'list', tags: ['b'], accent: '#00aa00' });
    });

    it('shows inline errors and does not save until they are fixed', async () => {
        const wrapper = mount(PluginSettingsForm, { props: { plugin: plugin() } });
        await field(wrapper, 'limit').find('input').setValue('40');
        await field(wrapper, 'accent').find('input[type="text"]').setValue('red');
        await submit(wrapper);
        expect(wrapper.emitted('save')).toBeUndefined();
        expect(field(wrapper, 'title').find('[role="alert"]').text()).toBe('Marketplace.setting_error_required');
        expect(field(wrapper, 'limit').find('[role="alert"]').text()).toBe('Marketplace.setting_error_max');
        expect(field(wrapper, 'accent').find('[role="alert"]').text()).toBe('Marketplace.setting_error_color');
        expect(field(wrapper, 'title').find('input').attributes('aria-invalid')).toBe('true');

        await field(wrapper, 'title').find('input').setValue('lower');
        expect(field(wrapper, 'title').find('[role="alert"]').text()).toBe('Marketplace.setting_error_pattern');
        await field(wrapper, 'title').find('input').setValue('Upper');
        await field(wrapper, 'limit').find('input').setValue('');
        await field(wrapper, 'accent').find('input[type="text"]').setValue('#123456');
        await submit(wrapper);
        expect(wrapper.emitted('save')[0][0]).toMatchObject({ title: 'Upper', limit: null, accent: '#123456' });
    });

    it('starts again from the saved config when the plugin changes', async () => {
        const wrapper = mount(PluginSettingsForm, { props: { plugin: plugin({ title: 'Hello' }) } });
        await field(wrapper, 'title').find('input').setValue('Draft');
        await wrapper.setProps({ plugin: plugin({ title: 'Saved' }) });
        expect(field(wrapper, 'title').find('input').element.value).toBe('Saved');
    });
});
