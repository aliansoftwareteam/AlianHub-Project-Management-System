import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TIME_PLUGIN, isTimeDashCard, timeTrackingOn, timeTrackingGuard } from '@/plugins/timeTracking';
import { CARD_CATALOG } from '@/plugins/dashboard/cardCatalog';

const store = vi.hoisted(() => ({ getters: {}, dispatch: vi.fn() }));
vi.mock('@/store', () => ({ default: store }));

const state = (list, extra = {}) => ({ loaded: true, loadFailed: false, list, ...extra });
const time = (status) => ({ pluginId: TIME_PLUGIN, status });

describe('whether time tracking is on', () => {
    it('follows the plugin once the list has loaded', () => {
        expect(timeTrackingOn(state([time('active')]))).toBe(true);
        expect(timeTrackingOn(state([time('inactive')]))).toBe(false);
    });

    it('is off when the plugin is missing from a loaded list, which is how an uninstalled one looks', () => {
        expect(timeTrackingOn(state([{ pluginId: 'alianhub-pdf-tools', status: 'active' }]))).toBe(false);
    });

    it('counts as on until the list loads, and when it cannot load', () => {
        expect(timeTrackingOn(state([], { loaded: false }))).toBe(true);
        expect(timeTrackingOn(state([], { loadFailed: true }))).toBe(true);
    });
});

describe('the time routes guard', () => {
    beforeEach(() => {
        store.dispatch.mockReset();
        store.getters = { 'plugins/loaded': true, 'plugins/timeTrackingOn': true };
    });

    it('lets the route open while time tracking is on', async () => {
        expect(await timeTrackingGuard({ params: { cid: 'c1' } })).toBe(true);
    });

    it("sends the person to the plugin's page while it is off", async () => {
        store.getters['plugins/timeTrackingOn'] = false;
        expect(await timeTrackingGuard({ params: { cid: 'c1' } })).toEqual({ name: 'PluginPage', params: { cid: 'c1', pluginId: TIME_PLUGIN } });
    });

    it('loads the plugin list first on a deep link', async () => {
        store.getters['plugins/loaded'] = false;
        store.dispatch.mockResolvedValue();
        await timeTrackingGuard({ params: { cid: 'c1' } });
        expect(store.dispatch).toHaveBeenCalledWith('plugins/fetchPlugins');
    });
});

describe('time dashboard cards', () => {
    it('names cards that exist in the catalogue', () => {
        expect(CARD_CATALOG.filter((entry) => isTimeDashCard(entry.key)).map((entry) => entry.key)).toEqual(['MyTimeCard', 'TeamLoggedVsEtaCard']);
        expect(isTimeDashCard('DueSoonCard')).toBe(false);
    });
});
