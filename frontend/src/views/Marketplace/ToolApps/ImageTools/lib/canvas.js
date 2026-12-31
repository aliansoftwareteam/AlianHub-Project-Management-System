import { FORMATS, sizeProblem } from './formats';

export class ImageToolError extends Error {
    constructor(code, details = {}) {
        super(code);
        this.code = code;
        this.details = details;
    }
}

export function assertSize(width, height) {
    const problem = sizeProblem(width, height);
    if (problem) throw new ImageToolError(problem, { width, height });
}

function loadWithElement(blob) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) });
        img.onerror = () => { URL.revokeObjectURL(url); reject(new ImageToolError('unreadable')); };
        img.src = url;
    });
}

/* createImageBitmap applies EXIF orientation; it cannot read SVG, which the <img> path can. */
export async function loadImage(blob) {
    let loaded = null;
    if (typeof createImageBitmap === 'function') {
        try {
            const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
            loaded = { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
        } catch { loaded = null; }
    }
    if (!loaded) loaded = await loadWithElement(blob);
    if (!loaded.width || !loaded.height) {
        loaded.close();
        throw new ImageToolError('unreadable');
    }
    return loaded;
}

export function makeCanvas(width, height) {
    assertSize(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    return canvas;
}

export function context2d(canvas, options) {
    const ctx = canvas.getContext('2d', options);
    if (!ctx) throw new ImageToolError('no_canvas');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    return ctx;
}

export function canvasToBlob(canvas, type = 'image/png', quality) {
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new ImageToolError('encode_failed'))), type, quality);
    });
}

export async function encodeCanvas(canvas, type, quality) {
    const blob = await canvasToBlob(canvas, type, quality);
    if (blob.type !== type) throw new ImageToolError('format_unsupported', { type });
    return blob;
}

const support = new Map();

/* A canvas silently writes PNG for a type it cannot encode, so the answer is in the blob's type. */
export function canEncode(type) {
    if (type === 'image/png') return Promise.resolve(true);
    if (!support.has(type)) {
        const probe = document.createElement('canvas');
        probe.width = 2;
        probe.height = 2;
        support.set(type, canvasToBlob(probe, type, 0.8).then((blob) => blob.type === type, () => false));
    }
    return support.get(type);
}

export async function encodableFormats() {
    const flags = await Promise.all(FORMATS.map((format) => canEncode(format.mime)));
    return FORMATS.map((format, i) => ({ ...format, supported: flags[i] }));
}

export function drawScaled(source, width, height, { background } = {}) {
    const canvas = makeCanvas(width, height);
    const ctx = context2d(canvas);
    if (background) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
}

export function previewScale(width, height, maxSide = 1000) {
    return Math.min(1, maxSide / Math.max(width, height));
}

export function readBytes(blob) {
    return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer));
}
