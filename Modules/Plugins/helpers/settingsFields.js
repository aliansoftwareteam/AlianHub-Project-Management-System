/* The settings a plugin declares in settingsPanel.fields, and what a saved value must be.
 * Nothing required, so the settings form shares it with the server. */

const FIELD_TYPES = Object.freeze(['text', 'number', 'boolean', 'select', 'multiselect', 'color']);
const MAX_FIELDS = 50;
const MAX_OPTIONS = 100;
const MAX_TEXT = 2000;
const MAX_LABEL = 200;
const MAX_HELP = 500;
const MAX_PATTERN = 200;
const KEY = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isEmpty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
const optionValue = (option) => (isPlainObject(option) ? option.value : option);
const optionValues = (field) => (field.options || []).map(optionValue);

function patternOf(field) {
    if (!field.pattern) return null;
    try {
        return new RegExp(`^(?:${field.pattern})$`);
    } catch {
        return null;
    }
}

/*
 * The error code for one value, or '' when it fits: required, type, min, max, pattern, option, color.
 * The server passes patterns: false, because a publisher's pattern could backtrack for seconds on the
 * one thread every company shares; the form checks it, and the value is only ever the admin's own.
 */
function checkValue(field, value, { patterns = true } = {}) {
    if (isEmpty(value)) return field.required ? 'required' : '';
    switch (field.type) {
        case 'text': {
            if (typeof value !== 'string' || value.length > MAX_TEXT) return 'type';
            const pattern = patterns ? patternOf(field) : null;
            return pattern && !pattern.test(value) ? 'pattern' : '';
        }
        case 'number':
            if (typeof value !== 'number' || !Number.isFinite(value)) return 'type';
            if (typeof field.min === 'number' && value < field.min) return 'min';
            if (typeof field.max === 'number' && value > field.max) return 'max';
            return '';
        case 'boolean':
            return typeof value === 'boolean' ? '' : 'type';
        case 'select':
            return optionValues(field).includes(value) ? '' : 'option';
        case 'multiselect':
            return Array.isArray(value) && new Set(value).size === value.length && value.every((item) => optionValues(field).includes(item)) ? '' : 'option';
        case 'color':
            return typeof value === 'string' && COLOR.test(value) ? '' : 'color';
        default:
            return 'type';
    }
}

/* Keys the fields do not name are kept: an older version may have written them, and dropping them loses data. */
function checkConfig(fields, config, options) {
    const errors = {};
    for (const field of fields || []) {
        const code = checkValue(field, config?.[field.key], options);
        if (code) errors[field.key] = code;
    }
    return errors;
}

function fieldErrors(field, i) {
    const at = `settingsPanel.fields[${i}]`;
    if (!isPlainObject(field)) return [`${at} must be an object`];
    const errors = [];
    if (typeof field.key !== 'string' || !KEY.test(field.key)) errors.push(`${at}.key must start with a letter and use only letters, digits and _`);
    if (!FIELD_TYPES.includes(field.type)) errors.push(`${at}.type must be one of: ${FIELD_TYPES.join(', ')}`);
    if (typeof field.label !== 'string' || !field.label || field.label.length > MAX_LABEL) errors.push(`${at}.label is required, at most ${MAX_LABEL} characters`);
    if (field.help !== undefined && (typeof field.help !== 'string' || field.help.length > MAX_HELP)) errors.push(`${at}.help must be at most ${MAX_HELP} characters`);
    if (field.required !== undefined && typeof field.required !== 'boolean') errors.push(`${at}.required must be true or false`);
    if (field.type === 'select' || field.type === 'multiselect') {
        const options = field.options;
        const values = Array.isArray(options) ? options.map(optionValue) : [];
        if (!Array.isArray(options) || !options.length || options.length > MAX_OPTIONS) {
            errors.push(`${at}.options must list 1 to ${MAX_OPTIONS} choices`);
        } else if (values.some((value) => typeof value !== 'string' && typeof value !== 'number') || new Set(values).size !== values.length
            || options.some((option) => isPlainObject(option) && option.label !== undefined && typeof option.label !== 'string')) {
            errors.push(`${at}.options must be distinct strings or numbers, or { value, label }`);
        }
    }
    for (const bound of ['min', 'max']) {
        if (field[bound] !== undefined && (field.type !== 'number' || typeof field[bound] !== 'number' || !Number.isFinite(field[bound]))) errors.push(`${at}.${bound} must be a number on a number field`);
    }
    if (typeof field.min === 'number' && typeof field.max === 'number' && field.min > field.max) errors.push(`${at}.min must not exceed max`);
    if (field.pattern !== undefined && (field.type !== 'text' || typeof field.pattern !== 'string' || field.pattern.length > MAX_PATTERN || !patternOf(field))) {
        errors.push(`${at}.pattern must be a valid regular expression of at most ${MAX_PATTERN} characters on a text field`);
    }
    if (!errors.length && field.default !== undefined && checkValue({ ...field, required: false }, field.default)) errors.push(`${at}.default does not fit the field`);
    return errors;
}

function validateFields(fields) {
    if (fields === undefined) return [];
    if (!Array.isArray(fields) || fields.length > MAX_FIELDS) return [`settingsPanel.fields must be an array of at most ${MAX_FIELDS} fields`];
    const errors = fields.flatMap(fieldErrors);
    const keys = fields.map((field) => field?.key);
    const repeated = keys.filter((key, i) => key && keys.indexOf(key) !== i);
    if (repeated.length) errors.push(`settingsPanel.fields keys must be unique: ${[...new Set(repeated)].join(', ')}`);
    return errors;
}

const settingsFieldsOf = (plugin) => (Array.isArray(plugin?.settingsPanel?.fields) ? plugin.settingsPanel.fields : []);

module.exports = {
    FIELD_TYPES,
    MAX_TEXT,
    checkValue,
    checkConfig,
    validateFields,
    optionValue,
    settingsFieldsOf,
};
