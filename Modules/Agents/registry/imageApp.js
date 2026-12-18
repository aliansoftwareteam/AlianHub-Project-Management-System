const { RISK, SCOPE, read, group } = require('../registryKit');
const toolApps = require('../../Mcp/toolApps/flags');

const compute = (key, label) => ({ key, label, risk: RISK.LOW, undoable: false, write: false, cost: 'compute', permission: 'task.task_attachments' });

const ACTIONS = [
    { ...compute('image.info', 'Read image details and metadata'), cost: 'read' },
    compute('image.resize', 'Resize an image'),
    compute('image.convert', 'Convert an image to another format'),
    compute('image.compress', 'Compress an image'),
    compute('image.rotate', 'Rotate or flip an image'),
    compute('image.crop', 'Crop an image'),
    compute('image.strip_metadata', 'Remove metadata from an image'),
    compute('image.watermark', 'Add a watermark to an image'),
];

const RATINGS = Object.fromEntries(ACTIONS.map((action) => [action.key, read(SCOPE.TASK)]));

module.exports = group(() => toolApps.enabled('image'), ACTIONS, RATINGS);
