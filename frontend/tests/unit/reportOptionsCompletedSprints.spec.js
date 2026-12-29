import { describe, expect, it, vi } from 'vitest';

const lists = [
    { _id: 's1', name: 'Running', deletedStatusKey: 0, state: 'active' },
    { _id: 's2', name: 'Completed', deletedStatusKey: 2, isScrum: true, state: 'closed' },
    { _id: 's3', name: 'Archived list', deletedStatusKey: 2 },
    { _id: 's4', name: 'In the trash', deletedStatusKey: 1, isScrum: true, state: 'closed' },
];

vi.mock('@/services', () => ({ apiRequest: vi.fn(async (method, url) => ({ data: url.includes('collection=sprints') ? lists : [{ _id: 'p1', ProjectName: 'Shop' }] })) }));
vi.mock('vuex', () => ({ useStore: () => ({ getters: {} }) }));
vi.mock('@/composable', () => ({ useGetterFunctions: () => ({ getUser: () => ({}) }) }));

const { useReportOptions } = await import('@/views/Timesheet/report/useReportOptions');

describe('the lists a time report can be filtered by', () => {
    it('keep a completed sprint, which is archived, and leave out other archived and trashed lists', async () => {
        const options = useReportOptions('c1');
        await options.loadListsFor(['p1']);
        expect(options.lists.value.map((option) => option.value).sort()).toEqual(['s1', 's2']);
    });
});
