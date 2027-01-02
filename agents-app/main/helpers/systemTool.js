const path = require('path').win32;

/* Windows looks for a bare name in the current folder first, so its own tools are started by their full path. */
const systemTool = (name, env = process.env) => path.join(env.SystemRoot || 'C:\\Windows', 'System32', name);

module.exports = { systemTool };
