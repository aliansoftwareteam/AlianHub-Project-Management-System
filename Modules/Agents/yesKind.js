// Which "Yes, …" a question's button says. The words live on the client; the server names only the kind.

const YES_KIND = Object.freeze({
    COMMENT: 'comment', STATUS: 'status', ASSIGN: 'assign', TASK_CREATE: 'task_create', TASK_UPDATE: 'task_update',
    DRAFT: 'draft', SEND: 'send', DELETE: 'delete', FILES: 'files', OTHER: 'other',
});
const YES_KINDS = Object.freeze(Object.values(YES_KIND));

const BY_ACTION = Object.freeze({
    'task.status.set': YES_KIND.STATUS, 'task.status.change': YES_KIND.STATUS,
    'task.assign': YES_KIND.ASSIGN, 'task.assignees.set': YES_KIND.ASSIGN,
    'task.create': YES_KIND.TASK_CREATE, 'task.add': YES_KIND.TASK_CREATE, 'task.task_create': YES_KIND.TASK_CREATE,
    'subtask.create': YES_KIND.TASK_CREATE, 'subtask.add': YES_KIND.TASK_CREATE, 'task.sub_task_create': YES_KIND.TASK_CREATE,
});

const BY_CHOICE_KIND = Object.freeze({ comment: YES_KIND.COMMENT, draft: YES_KIND.DRAFT, send: YES_KIND.SEND, delete: YES_KIND.DELETE, files: YES_KIND.FILES });

const ofAction = (action) => {
    const key = String(action || '');
    if (!key) return YES_KIND.OTHER;
    if (BY_ACTION[key]) return BY_ACTION[key];
    if (/^pdf\./.test(key)) return YES_KIND.FILES;
    let choiceKind = null;
    try { choiceKind = require('./actionChoices').kindOf(key); } catch (e) { choiceKind = null; }
    if (BY_CHOICE_KIND[choiceKind]) return BY_CHOICE_KIND[choiceKind];
    if (choiceKind === 'tasks' && /^task\./.test(key)) return YES_KIND.TASK_UPDATE;
    return YES_KIND.OTHER;
};

/* One kind for the whole proposal: changes of different kinds, or none, say "other". */
const ofProposal = (proposal) => {
    const changes = Array.isArray(proposal && proposal.changes) ? proposal.changes : [];
    const kinds = [...new Set(changes.map((c) => ofAction(c && c.action)))];
    return kinds.length === 1 ? kinds[0] : YES_KIND.OTHER;
};

module.exports = { YES_KIND, YES_KINDS, ofAction, ofProposal };
