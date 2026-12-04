import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';

vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));

import AskThread from '@/views/Ai/AskThread.vue';

const APPS = [{ id: 'notion', name: 'Notion', connected: true }, { id: 'github', name: 'GitHub', connected: false }];
const turn = (over) => ({ key: 't1', question: 'read content from Notion page "xyz" and GitHub', status: 'error', error: 'x', ...over });
const marked = (wrapper) => wrapper.findAll('.ask-thread__named').map((n) => n.text());
const mountThread = (turns) => mount(AskThread, { props: { turns, apps: APPS }, global: { stubs: { AskAnswer: true, AskPlanCard: true, AskConnectorNotes: true } } });

describe('a sent question', () => {
    it('keeps a connected app it names highlighted, with no chip and when reopened from history', () => {
        expect(marked(mountThread([turn({ mentions: [] })]))).toEqual(['Notion']);
        expect(marked(mountThread([turn({ mentions: undefined })]))).toEqual(['Notion']);
    });

    it('also highlights what its chips named, and an app that is not connected stays plain', () => {
        expect(marked(mountThread([turn({ question: 'add Budget review to Notion', mentions: [{ kind: 'task', id: 't9', title: 'Budget review' }] })]))).toEqual(['Budget review', 'Notion']);
        expect(marked(mountThread([turn({ question: 'open GitHub' })]))).toEqual([]);
    });
});
