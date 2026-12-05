import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { createStore } from 'vuex';
import en from '@/locales/en';

const { updateFlag, postTaskComment, toast } = vi.hoisted(() => ({
    updateFlag: vi.fn(() => Promise.resolve({ status: true })),
    postTaskComment: vi.fn(() => Promise.resolve({})),
    toast: { success: vi.fn(), error: vi.fn() }
}));
vi.mock('@/utils/TaskOperations', () => ({ default: { updateFlag } }));
vi.mock('@/utils/aiApply', () => ({ postTaskComment }));
vi.mock('vue-toast-notification', () => ({ useToast: () => toast }));
vi.mock('@/composable', () => ({ useGetterFunctions: () => ({ getUser: (id) => ({ id, Employee_Name: 'Priya Shah' }) }) }));

import TaskFlagMark from '@/views/Projects/components/TaskFlagMark.vue';
import TaskFlagDialog from '@/components/molecules/TaskFlag/TaskFlagDialog.vue';
import { closeFlagDialog, flagDialog, openFlagDialog, requestUnflag } from '@/views/Projects/composables/taskFlagState';

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
config.global.plugins = [i18n];

const task = (overrides = {}) => ({ _id: 't1', TaskName: 'Write the brief', ProjectID: 'p1', sprintId: 's1', ...overrides });
const store = () => createStore({ getters: { 'settings/companyOwnerDetail': () => ({ userId: 'owner' }) } });

const mountDialog = () => mount(TaskFlagDialog, {
    props: { teleport: false },
    global: { plugins: [i18n, store()], provide: { $userId: { value: 'u1' } } }
});

describe('the flag mark', () => {
    it('shows nothing on a task that is not flagged', () => {
        expect(mount(TaskFlagMark, { props: { task: task() } }).find('[data-test="flag-mark"]').exists()).toBe(false);
    });

    it('names the reason on a flagged task', () => {
        const mark = mount(TaskFlagMark, { props: { task: task({ flagged: true, flagReason: 'Blocked by the client' }) } }).find('[data-test="flag-mark"]');
        expect(mark.attributes('aria-label')).toBe('Flagged: Blocked by the client');
    });
});

describe('the flag dialog', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        closeFlagDialog();
    });
    afterEach(() => closeFlagDialog());

    it('flags the task with the reason typed and posts the reason as a comment', async () => {
        const wrapper = mountDialog();
        openFlagDialog(task());
        await flushPromises();
        await wrapper.find('[data-test="flag-reason"]').setValue('  Waiting on sign-off  ');
        await wrapper.find('form').trigger('submit');
        await flushPromises();

        expect(updateFlag).toHaveBeenCalledWith(expect.objectContaining({ flagged: true, reason: 'Waiting on sign-off', task: expect.objectContaining({ _id: 't1' }) }));
        expect(postTaskComment).toHaveBeenCalledWith(expect.objectContaining({ _id: 't1' }), 'Flagged: Waiting on sign-off');
        expect(flagDialog.open).toBe(false);
        expect(toast.success).toHaveBeenCalled();
    });

    it('flags without a reason and posts no comment', async () => {
        const wrapper = mountDialog();
        openFlagDialog(task());
        await flushPromises();
        await wrapper.find('form').trigger('submit');
        await flushPromises();

        expect(updateFlag).toHaveBeenCalledWith(expect.objectContaining({ flagged: true, reason: '' }));
        expect(postTaskComment).not.toHaveBeenCalled();
    });

    it('removes a flag a row asks it to, without opening', async () => {
        mountDialog();
        requestUnflag(task({ flagged: true }));
        await flushPromises();

        expect(updateFlag).toHaveBeenCalledWith(expect.objectContaining({ flagged: false }));
        expect(flagDialog.open).toBe(false);
        expect(flagDialog.unflag).toBe(null);
    });

    it('says so when the flag is not saved', async () => {
        updateFlag.mockRejectedValueOnce({ status: false });
        const wrapper = mountDialog();
        openFlagDialog(task());
        await flushPromises();
        await wrapper.find('form').trigger('submit');
        await flushPromises();

        expect(toast.error).toHaveBeenCalled();
        expect(postTaskComment).not.toHaveBeenCalled();
    });
});
