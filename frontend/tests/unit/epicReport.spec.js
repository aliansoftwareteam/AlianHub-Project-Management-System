import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const api = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('@/services', () => api);
vi.mock('@/utils/chartTokens', async () => {
    const { ref } = await import('vue');
    return { useChartTokens: () => ref({ series: ['b', 'o', 'w', 'a', 'd', 'i'], ink2: 'i', grid: 'g', surface: 's' }) };
});

import EpicReport from '@/views/Projects/EpicsView/EpicReport.vue';
import { chartEnd, dayTime, dueGapDays, forecastNote, reportSeries } from '@/views/Projects/EpicsView/epicReport';

const row = (day, scope, done, points = {}) => ({ day, scope, done, remaining: scope === null ? null : scope - done, scopePoints: points.scope ?? 0, donePoints: points.done ?? 0 });
const REPORT = {
    from: '2026-12-19', to: '2026-12-23', today: '2026-12-21', due: '2026-12-23',
    days: [row('2026-12-19', 4, 0, { scope: 8 }), row('2026-12-20', 5, 1, { scope: 10, done: 2 }), row('2026-12-21', 5, 2, { scope: 10, done: 3 }), row('2026-12-22', null, null), row('2026-12-23', null, null)],
    rate: 2 / 14, remaining: 3, forecast: '2027-01-11', hasPoints: true
};

describe('epic report helpers', () => {
    it('draws the reached days and a forecast line from today to zero', () => {
        const lines = reportSeries(REPORT);
        expect(lines.remaining.map((point) => point.y)).toEqual([4, 4, 3]);
        expect(lines.scope.map((point) => point.y)).toEqual([4, 5, 5]);
        expect(lines.done.map((point) => point.y)).toEqual([0, 1, 2]);
        expect(lines.forecast).toEqual([{ x: dayTime('2026-12-21'), y: 3 }, { x: dayTime('2027-01-11'), y: 0 }]);
    });

    it('counts points when asked, with no forecast line', () => {
        const lines = reportSeries(REPORT, 'points');
        expect(lines.remaining.map((point) => point.y)).toEqual([8, 8, 7]);
        expect(lines.forecast).toEqual([]);
    });

    it('ends the chart at the later of the range and the forecast', () => {
        expect(chartEnd(REPORT)).toBe(dayTime('2027-01-11'));
        expect(chartEnd({ ...REPORT, forecast: null })).toBe(dayTime('2026-12-23'));
    });

    it('says how far the forecast passes the due date', () => {
        expect(dueGapDays(REPORT)).toBe(19);
        expect(dueGapDays({ ...REPORT, forecast: '2026-12-22' })).toBe(0);
        expect(dueGapDays({ ...REPORT, due: null })).toBe(0);
    });

    it('words the forecast, the all-done case and the no-rate case', () => {
        expect(forecastNote(REPORT)).toEqual({ key: 'Epics.report_at_pace', day: '2027-01-11' });
        expect(forecastNote({ ...REPORT, remaining: 0, forecast: null })).toEqual({ key: 'Epics.report_all_done' });
        expect(forecastNote({ ...REPORT, forecast: null })).toEqual({ key: 'Epics.report_no_forecast' });
        expect(forecastNote({ ...REPORT, days: [] })).toBeNull();
    });
});

const mountReport = async (data, status = true) => {
    api.apiRequest.mockReset();
    api.apiRequest.mockResolvedValue({ data: { status, data } });
    const wrapper = mount(EpicReport, { props: { epicId: 'e1', epicName: 'Checkout' }, global: { stubs: { ApexChart: true } } });
    await flushPromises();
    return wrapper;
};

describe('EpicReport', () => {
    it('reads the report of its epic and shows the forecast and the late warning', async () => {
        const wrapper = await mountReport(REPORT);
        expect(api.apiRequest).toHaveBeenCalledWith('get', '/api/v2/epics/e1/report');
        expect(wrapper.get('[data-report="forecast"]').text()).toContain('Epics.report_at_pace');
        expect(wrapper.find('[data-report="late"]').exists()).toBe(true);
        expect(wrapper.find('apex-chart-stub').exists()).toBe(true);
    });

    it('offers the points switch only when tasks have points', async () => {
        expect((await mountReport(REPORT)).find('[data-unit="points"]').exists()).toBe(true);
        expect((await mountReport({ ...REPORT, hasPoints: false })).find('[data-unit="points"]').exists()).toBe(false);
    });

    it('says so when the caller may not list tasks, or the epic has none', async () => {
        expect((await mountReport({ ...REPORT, days: [] })).find('[data-report="no-access"]').exists()).toBe(true);
        expect((await mountReport({ ...REPORT, days: [row('2026-12-21', 0, 0)] })).find('[data-report="empty"]').exists()).toBe(true);
    });

    it('offers a retry when the report fails', async () => {
        const wrapper = await mountReport(null, false);
        expect(wrapper.get('[role="alert"]').text()).toContain('Epics.report_failed');
    });
});
