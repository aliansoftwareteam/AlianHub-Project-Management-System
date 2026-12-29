const STEP = 65536;

const placeOf = (row) => (typeof row.planIndex === 'number' && Number.isFinite(row.planIndex) ? row.planIndex : null);

/* Where `taskIds` go among `rows`, a section's tasks in plan order: right before `beforeId`, right after `afterId`, or
 * last when neither is given. Answers the whole new order, or null for a task or a neighbour the section does not hold. */
const reorder = (rows, taskIds, { beforeId = '', afterId = '' } = {}) => {
    const byId = new Map(rows.map((row) => [String(row._id), row]));
    const moved = new Set(taskIds);
    const anchor = beforeId || afterId;
    if (!taskIds.every((id) => byId.has(id)) || (anchor && (!byId.has(anchor) || moved.has(anchor)))) return null;
    const others = rows.filter((row) => !moved.has(String(row._id)));
    const found = anchor ? others.findIndex((row) => String(row._id) === anchor) : others.length;
    const at = afterId && !beforeId ? found + 1 : found;
    return { order: [...others.slice(0, at), ...taskIds.map((id) => byId.get(id)), ...others.slice(at)], at };
};

/* The places to write, as [{ _id, planIndex }]: only the moved tasks when there is room between their neighbours,
 * otherwise every task of the section, STEP apart. */
const placesFor = (order, at, count) => {
    const before = at > 0 ? placeOf(order[at - 1]) : null;
    const next = order[at + count];
    const after = next ? placeOf(next) : null;
    const spread = (from, step) => order.slice(at, at + count).map((row, index) => ({ _id: row._id, planIndex: from + step * (index + 1) }));
    if (at === 0 && after !== null) return spread(after - STEP * (count + 1), STEP);
    if (before !== null && after === null) return spread(before, STEP);
    if (before !== null && after !== null) {
        const step = (after - before) / (count + 1);
        if (step >= 1) return spread(before, step);
    }
    return order.map((row, index) => ({ _id: row._id, planIndex: STEP * (index + 1) }));
};

module.exports = { STEP, reorder, placesFor };
