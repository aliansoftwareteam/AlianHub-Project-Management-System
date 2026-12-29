const MAX_EXPANDED = 5000000;

/* A few hundred bytes of YAML aliases can stand for billions of items, and writing them out as JSON freezes the server. */
function assertExpandedSize(value, max = MAX_EXPANDED) {
    const stack = [value];
    let size = 0;
    while (stack.length) {
        const item = stack.pop();
        size += typeof item === 'string' ? item.length + 1 : 1;
        if (item && typeof item === 'object') {
            const keys = Array.isArray(item) ? null : Object.keys(item);
            if (keys) keys.forEach((key) => { size += key.length; });
            size += keys ? keys.length : item.length;
            if (size <= max) (keys ? keys.map((key) => item[key]) : item).forEach((child) => stack.push(child));
        }
        if (size > max) throw new Error('The YAML repeats its own parts too many times to write out as JSON.');
    }
}

module.exports = { assertExpandedSize, MAX_EXPANDED };
