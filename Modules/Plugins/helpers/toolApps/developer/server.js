/* Server-only: the page has its own js-yaml copy and runs regexes in a worker. */
const vm = require('vm');
const yaml = require('js-yaml');
const { runRegex } = require('./regex');
const { assertExpandedSize } = require('./yamlSize');

const REGEX_TIMEOUT_MS = 1000;

function yamlToJson(text, { indent = 2 } = {}) {
    let value;
    try {
        value = yaml.load(text, { schema: yaml.CORE_SCHEMA, json: true });
    } catch (error) {
        throw new Error(`The YAML is not valid: ${error.reason || error.message}${error.mark ? ` (line ${error.mark.line + 1}, column ${error.mark.column + 1})` : ''}.`);
    }
    assertExpandedSize(value);
    return JSON.stringify(value === undefined ? null : value, null, indent);
}

function jsonToYaml(text) {
    let value;
    try {
        value = JSON.parse(text);
    } catch (error) {
        throw new Error(`The JSON is not valid: ${error.message}`);
    }
    return yaml.dump(value, { noRefs: true, lineWidth: -1 });
}

/* A vm timeout interrupts the regex engine mid-backtrack, which a plain try/catch never could. */
function runRegexSafely(options, { timeout = REGEX_TIMEOUT_MS } = {}) {
    const context = vm.createContext({ runRegex, options });
    try {
        return vm.runInContext('runRegex(options)', context, { timeout });
    } catch (error) {
        if (error && error.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
            throw new Error(`The pattern took longer than ${timeout} ms and was stopped. It probably backtracks catastrophically; simplify nested quantifiers such as (a+)+.`);
        }
        throw error;
    }
}

module.exports = { yamlToJson, jsonToYaml, runRegexSafely, REGEX_TIMEOUT_MS };
