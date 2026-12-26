export const MAX_SIDE = 16384;
export const MAX_MEGAPIXELS = 50;
export const MAX_PIXELS = MAX_MEGAPIXELS * 1000 * 1000;
export const IMAGE_ACCEPT = 'image/*';

export const FORMATS = [
    { mime: 'image/png', ext: 'png', label: 'PNG', lossy: false, alpha: true },
    { mime: 'image/jpeg', ext: 'jpg', label: 'JPEG', lossy: true, alpha: false },
    { mime: 'image/webp', ext: 'webp', label: 'WebP', lossy: true, alpha: true },
    { mime: 'image/avif', ext: 'avif', label: 'AVIF', lossy: true, alpha: true },
];

const SIGNATURES = [
    { mime: 'image/png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
    { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    { mime: 'image/gif', test: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 },
    { mime: 'image/webp', test: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP' },
    { mime: 'image/bmp', test: (b) => b[0] === 0x42 && b[1] === 0x4d },
    { mime: 'image/tiff', test: (b) => (b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 0x2a) },
    { mime: 'image/x-icon', test: (b) => b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && b.length > 6 },
    { mime: 'image/avif', test: (b) => ascii(b, 4, 4) === 'ftyp' && ['avif', 'avis'].includes(ascii(b, 8, 4)) },
    { mime: 'image/svg+xml', test: (b) => /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(ascii(b, 0, Math.min(b.length, 512))) },
];

function ascii(bytes, start, length) {
    let out = '';
    for (let i = start; i < start + length && i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
}

export function sniffMime(bytes) {
    if (!bytes || bytes.length < 4) return '';
    return SIGNATURES.find((sig) => sig.test(bytes))?.mime || '';
}

export const formatOf = (mime) => FORMATS.find((format) => format.mime === mime) || null;

export const extFor = (mime) => formatOf(mime)?.ext || (String(mime).split('/')[1] || 'bin').replace('svg+xml', 'svg').replace('x-icon', 'ico');

export function baseName(name) {
    const clean = String(name || 'image').split(/[\\/]/).pop();
    return clean.replace(/\.[^.]+$/, '') || 'image';
}

export function renameFile(name, suffix, mime) {
    return `${baseName(name)}${suffix ? `_${suffix}` : ''}.${extFor(mime)}`;
}

/* Keeps the file's own type when a canvas can write it, so a JPEG stays a JPEG. */
export function outputTypeFor(inputMime, { needsAlpha = false } = {}) {
    const format = formatOf(inputMime);
    if (!format || format.mime === 'image/avif') return 'image/png';
    if (needsAlpha && !format.alpha) return 'image/png';
    return format.mime;
}

export function sizeProblem(width, height) {
    if (!(width >= 1 && height >= 1)) return 'empty';
    if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) return 'too_large';
    return '';
}

export function savings(before, after) {
    if (!before) return 0;
    return Math.round(((before - after) / before) * 100);
}
