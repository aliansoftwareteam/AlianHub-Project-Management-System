import { describe, expect, it } from 'vitest';
import { workspaceSwitchRoute } from '@/utils/workspaceSwitchRoute';

const at = (name, path, params) => ({ name, path, params });

describe('workspaceSwitchRoute (1871)', () => {
    it('lands on the project list when switching away from an open project', () => {
        const route = at('ProjectSprint', '/a/project/p1/s/s1', { cid: 'a', id: 'p1', sprintId: 's1' });
        expect(workspaceSwitchRoute(route, 'b')).toEqual({ name: 'Projects', params: { cid: 'b' } });
    });

    it('lands on Home when switching away from another record', () => {
        const route = at('PageEditor', '/a/pages/x', { cid: 'a', pageId: 'x' });
        expect(workspaceSwitchRoute(route, 'b')).toEqual({ name: 'Home', params: { cid: 'b' } });
    });

    it('stays on a screen that holds no record', () => {
        const route = at('inbox', '/a/inbox', { cid: 'a' });
        expect(workspaceSwitchRoute(route, 'b')).toEqual({ name: 'inbox', params: { cid: 'b' } });
    });

    it('keeps the id of a link into another workspace', () => {
        const route = at('Project', '/b/project/p2/p', { cid: 'b', id: 'p2' });
        expect(workspaceSwitchRoute(route, 'b')).toEqual({ name: 'Project', params: { cid: 'b', id: 'p2' } });
    });
});
