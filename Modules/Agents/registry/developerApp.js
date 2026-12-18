const { RISK, SCOPE, read, group } = require('../registryKit');
const toolApps = require('../../Mcp/toolApps/flags');

const tool = (key, label, cost = 'compute') => ({ key, label, risk: RISK.LOW, undoable: false, write: false, cost, permission: 'task.task_attachments' });

const ACTIONS = [
    tool('dev.json_format', 'Format or validate JSON'),
    tool('dev.yaml_json', 'Convert between YAML and JSON'),
    tool('dev.base64', 'Encode or decode Base64'),
    tool('dev.hash', 'Hash text or sign it with HMAC'),
    tool('dev.uuid', 'Generate UUIDs or Nano IDs'),
    tool('dev.jwt_decode', 'Decode a JWT without verifying it', 'read'),
    tool('dev.timestamp', 'Convert a timestamp or date', 'read'),
    tool('dev.regex_test', 'Test a regular expression'),
    tool('dev.cron_explain', 'Explain a cron expression', 'read'),
];

const RATINGS = Object.fromEntries(ACTIONS.map((action) => [action.key, read(SCOPE.TASK)]));

module.exports = group(() => toolApps.enabled('developer'), ACTIONS, RATINGS);
