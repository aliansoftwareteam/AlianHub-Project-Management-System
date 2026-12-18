const { RISK, SCOPE, read, group } = require('../registryKit');
const toolApps = require('../../Mcp/toolApps/flags');

const ACTIONS = [
    { key: 'text.stats', label: 'Count words and characters in text', risk: RISK.LOW, undoable: false, write: false, cost: 'read', permission: 'task.task_attachments' },
    { key: 'text.case', label: 'Change the case of text', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'text.lines', label: 'Sort, dedupe or clean up lines of text', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'text.diff', label: 'Compare two texts', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'text.markdown_html', label: 'Convert Markdown to HTML', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'text.extract', label: 'Find emails, links and numbers in text', risk: RISK.LOW, undoable: false, write: false, cost: 'read', permission: 'task.task_attachments' },
];

const RATINGS = Object.fromEntries(ACTIONS.map((action) => [action.key, read(SCOPE.TASK)]));

module.exports = group(() => toolApps.enabled('text'), ACTIONS, RATINGS);
