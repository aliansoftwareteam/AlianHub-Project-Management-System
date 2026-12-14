const { isOn } = require('./defaultOn');

const ACTIONS = Object.freeze(['pdf.merge', 'pdf.split', 'pdf.rotate', 'pdf.watermark', 'pdf.page_numbers', 'pdf.info']);

const enabled = () => isOn(process.env.MCP_TOOLS_PDF);

module.exports = { ACTIONS, enabled };
