import { MAX_INPUT_BYTES } from './csv';

export async function readFileText(file, maxBytes = MAX_INPUT_BYTES) {
    if (file.size > maxBytes) throw Object.assign(new Error('too_large'), { code: 'too_large' });
    return file.text();
}

export const baseName = (name, fallback = 'data') => String(name || '').replace(/\.[^.]*$/, '').trim() || fallback;

export const DELIMITER_OPTIONS = [
    { value: ',', label: 'DataTools.delim_comma', ext: 'csv', mime: 'text/csv' },
    { value: '\t', label: 'DataTools.delim_tab', ext: 'tsv', mime: 'text/tab-separated-values' },
    { value: ';', label: 'DataTools.delim_semicolon', ext: 'csv', mime: 'text/csv' },
    { value: '|', label: 'DataTools.delim_pipe', ext: 'txt', mime: 'text/plain' },
];

export const delimiterInfo = (value) => DELIMITER_OPTIONS.find((option) => option.value === value) || DELIMITER_OPTIONS[0];
