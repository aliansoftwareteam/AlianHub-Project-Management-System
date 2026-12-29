const { isOn } = require('../defaultOn');

/* Read by the agent registry too, so this file must not require anything that reaches back into it. */
const FLAGS = Object.freeze({
    image: 'MCP_TOOLS_IMAGE',
    developer: 'MCP_TOOLS_DEVELOPER',
    text: 'MCP_TOOLS_TEXT',
    data: 'MCP_TOOLS_DATA_FILES',
});

const enabled = (key) => Boolean(FLAGS[key]) && isOn(process.env[FLAGS[key]]);

module.exports = { FLAGS, enabled };
