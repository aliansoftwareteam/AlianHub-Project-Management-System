import { madeProjectIds, openedProjectId, trashedProjectIds } from '@/composable/approvedProjectIds';

const refusalOf = (source, fallback) => source?.response?.data?.statusText || source?.data?.statusText || source?.message || fallback;

/* A change that was carried out in part (a project setup) names what it could not make; each counts as one thing not done. */
const notMadeIn = (change) => (Array.isArray(change?.result?.notMade) ? change.result.notMade : [])
    .filter((entry) => entry && typeof entry.error === 'string')
    .map((entry) => ({ ok: false, error: typeof entry.name === 'string' && entry.name ? `${entry.name}: ${entry.error}` : entry.error }));

export const unappliedOf = (data) => (Array.isArray(data?.applied) ? data.applied : [])
    .flatMap((change) => (change && change.ok === false ? [change] : notMadeIn(change)));

/* What an approval left to be made later: parts that wait for someone who may approve them, and parts that were
 * not made and can be tried once more. Each is a row of its own in the queue. */
const count = (list) => (Array.isArray(list) ? list.length : 0);
const laterOf = (data) => ({ waiting: count(data?.left?.waiting), retry: count(data?.left?.retry) });

export const laterLine = (t, data) => {
    const later = laterOf(data);
    return [later.waiting ? t('Inbox.queue_left_waiting') : '', later.retry ? t('Inbox.queue_left_retry') : ''].filter(Boolean).join(' ');
};

/* Why each part of an undo stayed as it was, in the server's words. */
const keptByUndo = (data) => (Array.isArray(data?.results) ? data.results : []).filter((part) => part && part.ok === false).map((part) => part.message || part.reason || '').filter(Boolean);

const paramsOf = (changes) => JSON.stringify((changes || []).map((change) => change.params));

export const changesEdited = (held, filed) => paramsOf(held) !== paramsOf(filed);

/* A proposal's results are kept per sent change, so a change's own is the nth of its action. */
export const deliveryOfChange = (delivery, changes, change) => {
    const sameAction = (entry) => entry.action === change.action;
    return (delivery || []).filter(sameAction)[(changes || []).filter(sameAction).indexOf(change)] || null;
};

/* A change with a card leaves for a connected app. It is approved only where its card is read. */
export const hasOutsideWrite = (changes) => (changes || []).some((change) => change?.card);

/* A lone write whose tool lets nothing be changed leaves Edit with nothing to do, not even a change to drop. */
export const nothingToEdit = (changes) => (changes || []).length === 1 && Boolean(changes[0]?.card) && !(changes[0].card.fields || []).length;

/* The card a person read is named in the approval, so one edited elsewhere since is refused rather than sent. */
export const withShownRevision = (proposal, body = {}) => (hasOutsideWrite(proposal.changes) ? { ...body, revision: proposal.revision || 0 } : body);

/* One decision through the agent API. A refusal is an answer, never a throw, so a caller working through several keeps going. */
export const decideOne = async (send, id, verb, body, fallback) => {
    try {
        const res = await send(id, verb, body);
        if (!res?.data?.status) return { id, ok: false, error: refusalOf(res, fallback) };
        const data = res.data.data || {};
        return { id, ok: true, undo: Boolean(data.undoUntil), unapplied: unappliedOf(data), left: keptByUndo(data), later: laterOf(data), standing: data.standing || null, reshown: data.reshown === true, reshownChanges: data.proposal?.changes || [], reshownRevision: data.proposal?.revision || 0, madeProjects: madeProjectIds(data), opens: openedProjectId(data), trashedProjects: trashedProjectIds(data) };
    } catch (error) {
        return { id, ok: false, error: refusalOf(error, fallback) };
    }
};

/* In turn, not at once: each approval is the single-approve call, and the server claims one proposal at a time. */
export const decideEach = async (ids, decide, onResult = () => {}) => {
    const results = [];
    for (const id of ids) {
        // eslint-disable-next-line no-await-in-loop
        const result = await decide(id);
        results.push(result);
        onResult(result);
    }
    return results;
};

const YES_KINDS = Object.freeze(['comment', 'status', 'assign', 'task_create', 'task_update', 'draft', 'send', 'delete', 'files', 'other']);

/* A row from before the server named its kind keeps the plain Approve. */
export const yesKeyOf = (proposal) => {
    const kind = proposal?.yesKind;
    if (typeof kind !== 'string' || !kind) return 'Inbox.approve';
    return `Inbox.yes_${YES_KINDS.includes(kind) ? kind : 'other'}`;
};
