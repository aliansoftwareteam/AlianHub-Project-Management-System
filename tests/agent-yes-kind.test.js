const yesKind = require('../Modules/Agents/yesKind');
const connectorTools = require('../Modules/Connectors/tools');

const of = (...actions) => yesKind.ofProposal({ changes: actions.map((action) => ({ action })) });

describe('the kind of yes a proposal asks for', () => {
    it.each([
        ['task.comment', 'comment'], ['comment.create', 'comment'], ['page.comment.reply', 'comment'], ['chat.post', 'comment'],
        ['task.status.set', 'status'], ['task.status.change', 'status'],
        ['task.assign', 'assign'], ['task.assignees.set', 'assign'],
        ['task.create', 'task_create'], ['task.add', 'task_create'], ['subtask.create', 'task_create'],
        ['task.update', 'task_update'], ['task.field.set', 'task_update'], ['task.move', 'task_update'], ['task.tags.add', 'task_update'],
        ['page.draft', 'draft'], ['page.update', 'draft'],
        ['pdf.merge', 'files'],
        ['project.create', 'other'], ['made.up.action', 'other'], ['', 'other'],
    ])('%s → %s', (action, kind) => {
        expect(of(action)).toBe(kind);
    });

    it('says send for a write to a connected app, draft for a draft tool, and delete for anything deleting', () => {
        const writes = connectorTools.writes();
        const send = writes.find((tool) => !/draft/i.test(tool.key));
        const draft = writes.find((tool) => /draft/i.test(tool.key));
        if (send) expect(of(send.key)).toBe('send');
        if (draft) expect(of(draft.key)).toBe('draft');
        expect(of('task.delete')).toBe('delete');
    });

    it('says other for mixed kinds or no changes, and the one kind when all changes share it', () => {
        expect(of('task.comment', 'task.status.set')).toBe('other');
        expect(of('task.comment', 'comment.create')).toBe('comment');
        expect(yesKind.ofProposal({ changes: [] })).toBe('other');
        expect(yesKind.ofProposal({})).toBe('other');
        expect(yesKind.ofProposal(null)).toBe('other');
    });

    it('only ever answers one of the ten kinds', () => {
        expect(yesKind.YES_KINDS).toEqual(['comment', 'status', 'assign', 'task_create', 'task_update', 'draft', 'send', 'delete', 'files', 'other']);
    });
});
