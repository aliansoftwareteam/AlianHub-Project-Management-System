const { RISK, SCOPE, read, group } = require('../registryKit');
const toolApps = require('../../Mcp/toolApps/flags');

const ACTIONS = [
    { key: 'data.csv_to_json', label: 'Convert CSV to JSON', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'data.json_to_csv', label: 'Convert JSON to CSV', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'data.csv_clean', label: 'Clean CSV rows', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'data.csv_stats', label: 'Summarise CSV columns', risk: RISK.LOW, undoable: false, write: false, cost: 'read', permission: 'task.task_attachments' },
];

const RATINGS = {
    'data.csv_to_json': read(SCOPE.TASK),
    'data.json_to_csv': read(SCOPE.TASK),
    'data.csv_clean': read(SCOPE.TASK),
    'data.csv_stats': read(SCOPE.TASK),
};

module.exports = group(() => toolApps.enabled('data'), ACTIONS, RATINGS);
