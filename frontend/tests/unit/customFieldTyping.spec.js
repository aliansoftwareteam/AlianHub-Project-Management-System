import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { createStore } from 'vuex';
import { ref } from 'vue';
import { plugin as formKit, defaultConfig } from '@formkit/vue';
import en from '@/locales/en';

vi.mock('@/services', () => ({ apiRequest: vi.fn(() => Promise.resolve({ status: 200, data: {} })) }));
vi.mock('@/store/index', () => ({ default: { commit: () => {}, dispatch: () => Promise.resolve(), getters: {}, state: {} } }));
const composable = vi.hoisted(() => {
    let next = 0;
    return {
        useCustomComposable: () => ({ checkPermission: () => true, makeUniqueId: () => `uid${++next}`, debounce: (fn) => fn }),
        useConvertDate: () => ({ convertDateFormat: (value) => String(value || '') }),
        useGetterFunctions: () => ({ getUser: (id) => ({ id }) })
    };
});
vi.mock('@/composable', () => composable);
vi.mock('@/composable/index', () => composable);
vi.mock('@/composable/index.js', () => composable);
vi.mock('@vuepic/vue-datepicker/dist/main.css', () => ({}));
vi.mock('@vuepic/vue-datepicker', () => ({ default: { name: 'VueDatePicker', render: () => null } }));

import CustomFieldRender from '@/plugins/customFieldView/component/molecules/customFieldTaskView/customFieldRender.vue';

const field = (fieldType) => ({ _id: `f-${fieldType}`, fieldType, fieldTitle: `A ${fieldType}`, fieldDescription: '', type: 'task', global: true, isDelete: true });
const FIELDS = ['text', 'textarea', 'email', 'number', 'money', 'phone'].map(field);
const task = (values = {}, more = {}) => ({
    _id: 't1', ProjectID: 'p1', TaskTypeKey: 1, ...more,
    customField: Object.fromEntries(Object.entries(values).map(([type, fieldValue]) => [`f-${type}`, { fieldValue }]))
});

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
const store = createStore({
    getters: {
        'settings/finalCustomFields': () => FIELDS, 'settings/selectedCompany': () => ({}), 'projectData/tasks': () => ({}), 'projectData/alltasks': () => []
    }
});

describe('typing in a custom field of the task panel', () => {
    let wrapper;
    const settle = () => vi.advanceTimersByTimeAsync(1500);
    const input = (type) => wrapper.findAll('.position-re')[FIELDS.findIndex((one) => one.fieldType === type)].get('input, textarea');
    const open = async (row) => {
        wrapper = mount(CustomFieldRender, {
            props: { task: row, editPermission: true },
            attachTo: document.body,
            global: { plugins: [i18n, store, [formKit, defaultConfig()]], provide: { $clientWidth: ref(1280), $defaultUserAvatar: '' }, stubs: { ToolTip: true, AiFieldMark: true, Skelaton: true } }
        });
        await settle();
    };
    const type = async (name, value) => {
        input(name).element.focus();
        await input(name).setValue(value);
    };
    const changedElsewhere = async (row) => {
        await wrapper.setProps({ task: row });
        await settle();
    };

    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] }));
    afterEach(() => {
        wrapper.unmount();
        vi.useRealTimers();
    });

    it.each([
        ['text', 'Mine', 'Theirs'], ['textarea', 'Mine', 'Theirs'], ['email', 'mine@example.com', 'theirs@example.com'],
        ['number', '42', '7'], ['money', '42', '7'], ['phone', '5551234', '5559999']
    ])('keeps what is typed in a %s field when that field changes elsewhere, and saves it', async (name, mine, theirs) => {
        await open(task());
        await type(name, mine);
        await changedElsewhere(task({ [name]: theirs }));
        expect(input(name).element.value).toBe(mine);

        input(name).element.blur();
        expect(wrapper.emitted('blurUpdate').at(-1).slice(0, 2)).toEqual([mine, expect.objectContaining({ _id: `f-${name}` })]);
    });

    it('keeps what is typed when something else on the task changes', async () => {
        await open(task());
        await type('text', 'Half a');
        await changedElsewhere(task({}, { TaskName: 'Renamed' }));
        expect(input('text').element.value).toBe('Half a');
    });

    it.each([['text', 'Old', 'New'], ['text', '', 'New'], ['number', 4, '7']])('leaves what came in meanwhile alone when the typing in a %s field is undone', async (name, before, theirs) => {
        await open(task({ [name]: before }));
        await type(name, `${before}1`);
        await changedElsewhere(task({ [name]: theirs }));
        await type(name, String(before));
        input(name).element.blur();
        await settle();
        expect(wrapper.emitted('blurUpdate')).toBeUndefined();
        expect(input(name).element.value).toBe(theirs);
    });

    it('shows what changed elsewhere in the other fields', async () => {
        await open(task({ email: 'old@example.com' }));
        await type('text', 'Half a');
        await changedElsewhere(task({ email: 'new@example.com' }));
        expect(input('email').element.value).toBe('new@example.com');
    });

    it('shows what changed elsewhere in a field that has the focus and nothing typed', async () => {
        await open(task({ text: 'Old' }));
        input('text').element.focus();
        await changedElsewhere(task({ text: 'New' }));
        expect(input('text').element.value).toBe('New');
    });

    it('follows the task again once the field is left', async () => {
        await open(task());
        await type('text', 'Mine');
        input('text').element.blur();
        await changedElsewhere(task({ text: 'Theirs' }));
        expect(input('text').element.value).toBe('Theirs');
    });
});
