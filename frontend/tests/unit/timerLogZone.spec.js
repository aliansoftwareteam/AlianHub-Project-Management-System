import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/services', () => ({ apiRequest }));
vi.mock('@/store/index', () => ({
    default: { getters: { 'users/users': [{ _id: 'user-1', Employee_Name: 'Tara Tracker', timeZone: 'Pacific/Kiritimati', Time_Zone: 'Pacific/Kiritimati' }] } }
}));

import { initTimer, startTimer, stopTimer } from '@/components/organisms/TaskDetailOverlay/useTaskTimer';
import { logTime } from '@/composable/useTimer';

const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const logged = () => apiRequest.mock.calls.filter(([method, url]) => method === 'post' && String(url).includes('manualLogtime')).map(([, , body]) => body);

beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('userId', 'user-1');
    apiRequest.mockReset();
    apiRequest.mockResolvedValue({ data: { status: true, data: {} } });
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 28, 5, 5));
});
afterEach(() => vi.useRealTimers());

describe('the zone sent with a logged time, for a person whose profile names another zone', () => {
    it('is the one the clock was read in when a timer stops', async () => {
        initTimer('user-1');
        await startTimer({ taskId: 'task-1', timeZone: 'Pacific/Kiritimati' });
        vi.advanceTimersByTime(3 * 60000);
        await stopTimer();

        expect(logged()).toHaveLength(1);
        expect(logged()[0]).toMatchObject({ logTimeDate: '2026-12-28', startLogTime: '05:05', endLogTime: '05:08', timeZone: HERE });
    });

    it('is the one the clock was read in when time is typed in', async () => {
        await logTime({ task: { taskId: 'task-1' }, minutes: 3 });
        expect(logged()[0]).toMatchObject({ logTimeDate: '2026-12-28', startLogTime: '05:02', endLogTime: '05:05', timeZone: HERE });
    });
});
