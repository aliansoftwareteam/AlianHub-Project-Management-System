const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');

/* The history lines with one of `keys` for `tasks`, with TaskId, Key and createdAt. History keeps
 * TaskId in whichever form its writer passed, so both the ObjectId and its string are matched. */
const historyLinesOf = async (companyId, tasks, keys) => {
    if (!tasks || !tasks.length) return [];
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.HISTORY,
        data: [
            { Key: { $in: keys }, TaskId: { $in: tasks.flatMap((task) => [task._id, String(task._id)]) } },
            { TaskId: 1, Key: 1, createdAt: 1 },
        ],
    }, 'find');
    return rows || [];
};

/* { [taskId]: Date } of each task's latest line with `key`. */
const latestLineByTask = (rows, key) => {
    const latest = new Map();
    (rows || []).forEach((row) => {
        if (!row || !row.createdAt || (key && row.Key !== key)) return;
        const id = String(row.TaskId);
        const at = new Date(row.createdAt);
        const held = latest.get(id);
        if (!held || at > held) latest.set(id, at);
    });
    return latest;
};

module.exports = { historyLinesOf, latestLineByTask };
