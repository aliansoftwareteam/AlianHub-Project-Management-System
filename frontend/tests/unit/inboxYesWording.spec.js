import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import en from '@/locales/en';

vi.mock('@/composable/agentProposals', () => ({ sendProposalDecision: vi.fn() }));
vi.mock('@/composable', () => ({ useGetterFunctions: () => ({ getUser: () => null }) }));

import ApprovalQueue from '@/views/Inbox/ApprovalQueue.vue';
import { yesKeyOf } from '@/views/Inbox/approvalQueue';

const row = (id, over = {}) => ({
    sourceType: 'proposal', sourceId: id, proposalId: id, kind: 'proposal', agentName: 'Writer', source: '', requestedBy: '',
    what: `Do ${id}`, why: '', changes: [{ action: 'task.comment', params: { taskId: 't1', body: 'Hi' }, label: 'Comment', reversible: true }],
    gate: null, locked: false, editable: true, createdAt: '2026-12-22T09:00:00.000Z', unread: true, ...over,
});

let wrapper;
afterEach(() => { wrapper?.unmount(); wrapper = null; });
const approveOf = (id) => wrapper.find(`[data-test="queue-row"][data-id="${id}"] [data-test="queue-approve"]`);
const approveText = (proposals, id) => {
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false });
    wrapper = mount(ApprovalQueue, { props: { proposals }, global: { plugins: [i18n], stubs: { ShellIcon: true } } });
    return approveOf(id).text();
};

describe('the Inbox says what a yes does', () => {
    it.each([
        ['comment', 'Yes, post the comment'], ['status', 'Yes, change the status'], ['task_create', 'Yes, create the task'],
        ['send', 'Yes, send it'], ['delete', 'Yes, delete it'], ['other', 'Yes, do it'],
    ])('%s reads "%s"', (yesKind, words) => {
        expect(approveText([row('p1', { yesKind })], 'p1')).toBe(words);
    });

    it('falls back to "Yes, do it" for a kind it does not know, and keeps Approve for a row with no kind', () => {
        expect(approveText([row('p1', { yesKind: 'launch_rocket' }), row('p2')], 'p1')).toBe('Yes, do it');
        expect(approveOf('p2').text()).toBe(en.Inbox.approve);
    });

    it('is announced with the words on the button first, so that voice control finds it', () => {
        approveText([row('p1', { yesKind: 'comment' }), row('p2')], 'p1');
        expect(approveOf('p1').attributes('aria-label')).toMatch(/^Yes, post the comment: .*Do p1/);
        expect(approveOf('p2').attributes('aria-label')).toMatch(/^Approve: .*Do p2/);
    });

    it('has words for every kind the server sends', () => {
        ['comment', 'status', 'assign', 'task_create', 'task_update', 'draft', 'send', 'delete', 'files', 'other']
            .forEach((kind) => expect(en.Inbox[yesKeyOf({ yesKind: kind }).split('.')[1]]).toBeTruthy());
    });
});
