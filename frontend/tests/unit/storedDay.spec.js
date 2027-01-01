import { afterEach, describe, expect, it, vi } from 'vitest';
import { endOfPickedDay, storedDay } from '@/utils/storedDay';
import { dayLabel, storedDayLabel } from '@/views/Billing/useBilling';

const ZONES = ['America/New_York', 'America/Los_Angeles', 'UTC', 'Asia/Kolkata', 'Pacific/Auckland'];
const local = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours()];

afterEach(() => vi.unstubAllEnvs());

describe('a day that was picked without a time', () => {
    it.each(ZONES)('is that same day in %s', (zone) => {
        vi.stubEnv('TZ', zone);
        expect(new Date(2026, 6, 1).getTimezoneOffset() === 0).toBe(zone === 'UTC');
        expect(local(storedDay('2026-12-01T00:00:00.000Z'))).toEqual([2026, 12, 1, 0]);
        expect(local(storedDay('2026-07-04'))).toEqual([2026, 7, 4, 0]);
        expect(local(storedDay(Date.UTC(2027, 0, 1)))).toEqual([2027, 1, 1, 0]);
        expect(storedDayLabel('2026-12-01T00:00:00.000Z')).toBe('Dec 1');
    });

    it('leaves a moment and a day stored at the reader\'s own midnight alone', () => {
        vi.stubEnv('TZ', 'America/New_York');
        const ownMidnight = new Date(2026, 11, 1);
        expect(storedDay(ownMidnight).getTime()).toBe(ownMidnight.getTime());
        expect(storedDay('2026-12-01T01:30:00.000Z').toISOString()).toBe('2026-12-01T01:30:00.000Z');
    });

    it('answers null for no date and for one that cannot be read', () => {
        vi.stubEnv('TZ', 'America/New_York');
        expect([null, undefined, '', 0, 'soon'].map(storedDay)).toEqual([null, null, null, null, null]);
        expect([null, 0].map(storedDayLabel)).toEqual(['', '']);
    });
});

describe('the end of a picked day', () => {
    it.each(ZONES)('is the last moment of it in %s', (zone) => {
        vi.stubEnv('TZ', zone);
        const end = endOfPickedDay('2026-12-01');
        expect(local(end)).toEqual([2026, 12, 1, 23]);
        expect(local(new Date(end.getTime() + 1))).toEqual([2026, 12, 2, 0]);
    });

    it('is null when no day was picked', () => {
        expect([endOfPickedDay(''), endOfPickedDay(undefined)]).toEqual([null, null]);
    });
});

it('a time log is labelled by the moment it began, even at exactly midnight UTC', () => {
    vi.stubEnv('TZ', 'America/New_York');
    expect(dayLabel(Date.UTC(2026, 11, 2))).toBe('Dec 1');
});
