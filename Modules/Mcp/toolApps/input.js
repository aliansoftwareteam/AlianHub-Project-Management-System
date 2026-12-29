const MB = 1024 * 1024;

const str = (value, max = 500) => String(value === undefined || value === null ? '' : value).slice(0, max);

function bufferFrom(value, { label = 'file', maxBytes = 20 * MB } = {}) {
    if (!value || typeof value !== 'string') throw new Error(`No ${label} provided. Send it as base64 in the arguments.`);
    const buf = Buffer.from(value.replace(/^data:[^,]*,/, ''), 'base64');
    if (!buf.length) throw new Error(`The ${label} is empty or not valid base64.`);
    if (buf.length > maxBytes) throw new Error(`The ${label} is ${(buf.length / MB).toFixed(1)} MB, over the ${Math.round(maxBytes / MB)} MB limit.`);
    return buf;
}

function textFrom(value, { label = 'text', maxChars = 2 * MB } = {}) {
    if (typeof value !== 'string') throw new Error(`No ${label} provided.`);
    if (value.length > maxChars) throw new Error(`The ${label} is ${value.length} characters, over the ${maxChars} limit.`);
    return value;
}

module.exports = { MB, str, bufferFrom, textFrom };
