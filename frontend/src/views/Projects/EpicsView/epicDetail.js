/* CommonJS so tests/epic-detail-view.test.js can require it directly. */
const NONE = 'none';
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const SUMMARY_TABS = Object.freeze(['status', 'assignee', 'tag']);
const FLAGS = Object.freeze(['overdue', 'blocked']);
const PARAM_OF = Object.freeze({ status: 'statusKey', assignee: 'assignee', tag: 'tag', overdue: 'overdue', blocked: 'blocked' });
const SOURCE_OF = Object.freeze({ status: ['byStatus', 'statusKey'], assignee: ['byAssignee', 'userId'], tag: ['byTag', 'tagId'] });

const epicIdFrom = (query) => {
    const id = String((query && query.epic) || '');
    return OBJECT_ID.test(id) ? id : '';
};

/* A filter is { kind, value }: one row of the summary, or the Overdue or Blocked tile. An empty value is "nobody" or "no tag". */
const sameFilter = (a, b) => Boolean(a && b) && a.kind === b.kind && String(a.value ?? '') === String(b.value ?? '');

const tasksPath = (epicId, filter, cursor) => {
    const params = [];
    if (filter && PARAM_OF[filter.kind]) {
        const value = FLAGS.includes(filter.kind) ? '1' : String(filter.value ?? '') || NONE;
        params.push(`${PARAM_OF[filter.kind]}=${encodeURIComponent(value)}`);
    }
    if (cursor) params.push(`cursor=${encodeURIComponent(cursor)}`);
    return `/api/v2/epics/${epicId}/tasks${params.length ? `?${params.join('&')}` : ''}`;
};

const summaryRows = (summary, tab) => {
    const source = SOURCE_OF[tab];
    if (!summary || !source) return [];
    const total = Number(summary.total) || 0;
    return (summary[source[0]] || [])
        .filter((row) => tab !== 'status' || (row[source[1]] !== null && row[source[1]] !== undefined))
        .map((row) => {
            const count = Number(row.count) || 0;
            return { kind: tab, value: row[source[1]] ?? '', count, share: total ? Math.round((count / total) * 100) : 0 };
        });
};

const percentDone = (summary) => {
    const total = Number(summary && summary.total) || 0;
    return total ? Math.min(100, Math.round(((Number(summary.done) || 0) / total) * 100)) : 0;
};

/* The saved-view row that filters a task view to one epic. */
const epicFilterRow = (epicId, option) => ({ name: { ...option }, comparison: { value: ':', name: 'Is' }, values: [String(epicId)], condition: '&&', date: '' });

module.exports = { NONE, SUMMARY_TABS, epicIdFrom, sameFilter, tasksPath, summaryRows, percentDone, epicFilterRow };
