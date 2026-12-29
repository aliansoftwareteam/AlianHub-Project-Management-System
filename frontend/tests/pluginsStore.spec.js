import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services', () => ({ apiRequest: vi.fn() }));

const { default: plugins } = await import('@/store/Plugins/index.js');

const update = { latestVersion: '1.2.0', compatible: true, addedPermissions: [] };
const stateWith = (list) => ({ ...plugins.state(), list });

describe('plugins store updates', () => {
    it('counts only updates this AlianHub can take', () => {
        const state = stateWith([
            { pluginId: 'a', status: 'active', update },
            { pluginId: 'b', status: 'inactive', update },
            { pluginId: 'c', status: 'active', update: { ...update, compatible: false } },
            { pluginId: 'd', status: 'active', update: null },
        ]);
        expect(plugins.getters.updateAvailable(state).map((p) => p.pluginId)).toEqual(['a', 'b']);
        expect(plugins.getters.updateFor(state)('c')).toMatchObject({ compatible: false });
        expect(plugins.getters.updateFor(state)('zzz')).toBeNull();
    });

    it('keeps a known update when a write answers with the bare row, and drops it when told', () => {
        const state = stateWith([{ pluginId: 'a', status: 'active', update }]);
        plugins.mutations.UPSERT_PLUGIN(state, { pluginId: 'a', status: 'inactive' });
        expect(state.list[0]).toEqual({ pluginId: 'a', status: 'inactive', update });
        plugins.mutations.UPSERT_PLUGIN(state, { pluginId: 'a', status: 'active', version: '1.2.0', update: null });
        expect(state.list[0].update).toBeNull();
    });
});
