const { RISK, SCOPE, read, write, group } = require('../registryKit');
const pdfFlag = require('../../Mcp/pdfFlag');

const ACTIONS = [
    { key: 'pdf.merge', label: 'Merge PDFs', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'pdf.split', label: 'Split a PDF by page ranges', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'pdf.rotate', label: 'Rotate PDF pages', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'pdf.watermark', label: 'Add watermark to a PDF', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'pdf.page_numbers', label: 'Add page numbers to a PDF', risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' },
    { key: 'pdf.info', label: 'Get PDF metadata and page count', risk: RISK.LOW, undoable: false, write: false, cost: 'read', permission: 'task.task_attachments' },
];

const RATINGS = {
    'pdf.merge': read(SCOPE.TASK),
    'pdf.split': read(SCOPE.TASK),
    'pdf.rotate': read(SCOPE.TASK),
    'pdf.watermark': read(SCOPE.TASK),
    'pdf.page_numbers': read(SCOPE.TASK),
    'pdf.info': read(SCOPE.TASK),
};

module.exports = group(pdfFlag.enabled, ACTIONS, RATINGS);
