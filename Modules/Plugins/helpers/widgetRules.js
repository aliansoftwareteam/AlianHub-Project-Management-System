/* What a manifest may say about its widgets. Nothing required, so the developer kit and the store share it. */

const WIDGET_TYPES = ['iframe', 'counter', 'chart'];
const CHART_TYPES = ['bar', 'line', 'area', 'pie', 'donut'];
const KEY = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const MAX_WIDGETS = 10;
const MAX_LABEL = 60;
const MAX_DESCRIPTION = 200;
const SIZE = { w: [3, 12], h: [4, 22] };

const inRange = (value, [min, max]) => Number.isInteger(value) && value >= min && value <= max;
const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

/* isUrl is the manifest's https rule (http only on localhost), passed in so this file needs no manifest import. */
function validateWidgets(widgets, isUrl) {
    if (!Array.isArray(widgets)) return ['widgets must be an array'];
    const errors = [];
    if (widgets.length > MAX_WIDGETS) errors.push(`at most ${MAX_WIDGETS} widgets`);
    const seen = new Set();
    widgets.forEach((w, i) => {
        const at = `widgets[${i}]`;
        if (!w || typeof w !== 'object') { errors.push(`${at} must be an object`); return; }
        if (typeof w.key !== 'string' || !KEY.test(w.key)) errors.push(`${at}.key must be lowercase letters, digits, - or _`);
        else if (seen.has(w.key)) errors.push(`${at}.key is used twice`);
        else seen.add(w.key);
        if (!isText(w.label, MAX_LABEL)) errors.push(`${at}.label is required, at most ${MAX_LABEL} characters`);
        if (w.description !== undefined && (typeof w.description !== 'string' || w.description.length > MAX_DESCRIPTION)) errors.push(`${at}.description is at most ${MAX_DESCRIPTION} characters`);
        if (!WIDGET_TYPES.includes(w.type)) errors.push(`${at}.type must be one of ${WIDGET_TYPES.join(', ')}`);
        if (w.type === 'iframe' && !isUrl(w.url)) errors.push(`${at}.url must be an https URL (http only on localhost)`);
        if ((w.type === 'counter' || w.type === 'chart') && !isUrl(w.dataUrl)) errors.push(`${at}.dataUrl must be an https URL (http only on localhost)`);
        if (w.size !== undefined && (!w.size || !inRange(w.size.w, SIZE.w) || !inRange(w.size.h, SIZE.h))) {
            errors.push(`${at}.size needs whole w ${SIZE.w.join('-')} and h ${SIZE.h.join('-')}`);
        }
    });
    return errors;
}

module.exports = { WIDGET_TYPES, CHART_TYPES, isText, validateWidgets };
