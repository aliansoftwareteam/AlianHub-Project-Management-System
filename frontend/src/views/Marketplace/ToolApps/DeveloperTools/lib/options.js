export const INDENTS = [
    { value: '2', label: 'DevTools.indent_2' },
    { value: '4', label: 'DevTools.indent_4' },
    { value: 'tab', label: 'DevTools.indent_tab' },
];

export const indentValue = (value) => (value === 'tab' ? '\t' : Number(value) || 2);

export function localTimeZone() {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
        return 'UTC';
    }
}

export function timeZoneList() {
    const listed = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
    return Array.from(new Set(['UTC', localTimeZone(), ...listed]));
}

export function previewValue(value, max = 160) {
    if (value === undefined) return '';
    const text = JSON.stringify(value);
    return text.length > max ? `${text.slice(0, max)}…` : text;
}
