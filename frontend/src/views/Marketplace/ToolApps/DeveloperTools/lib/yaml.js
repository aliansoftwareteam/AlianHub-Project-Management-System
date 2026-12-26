import yaml from 'js-yaml';
import { assertExpandedSize, codedError } from './shared';

export function yamlToJson(text, indent = 2) {
    let value;
    try {
        value = yaml.load(text, { schema: yaml.CORE_SCHEMA, json: true });
    } catch (error) {
        const where = error.mark ? { line: error.mark.line + 1, column: error.mark.column + 1 } : { line: '?', column: '?' };
        throw codedError('yaml_invalid', { ...where, reason: error.reason || error.message }, error.message);
    }
    assertExpandedSize(value);
    return JSON.stringify(value === undefined ? null : value, null, indent);
}

export function jsonToYaml(text, indent = 2) {
    let value;
    try {
        value = JSON.parse(text);
    } catch (error) {
        throw codedError('json_invalid', { reason: error.message }, error.message);
    }
    return yaml.dump(value, { indent, noRefs: true, lineWidth: -1 });
}
