const clampByte = (value) => (value < 0 ? 0 : value > 255 ? 255 : value);

export const NEUTRAL_ADJUSTMENTS = Object.freeze({ brightness: 0, contrast: 0, saturation: 0, grayscale: 0, sepia: 0, invert: false, blur: 0, sharpen: 0 });

export const isNeutral = (adjust) => Object.keys(NEUTRAL_ADJUSTMENTS).every((key) => !adjust[key] || adjust[key] === NEUTRAL_ADJUSTMENTS[key]);

/* brightness, contrast and saturation run -100..100; grayscale and sepia 0..100. Works in place on RGBA bytes. */
export function adjustPixels(data, { brightness = 0, contrast = 0, saturation = 0, grayscale = 0, sepia = 0, invert = false } = {}) {
    const bright = (brightness / 100) * 255;
    const c = (Math.max(-100, Math.min(100, contrast)) / 100) * 255;
    const contrastFactor = (259 * (c + 255)) / (255 * (259 - c));
    const sat = 1 + saturation / 100;
    const gray = grayscale / 100;
    const sep = sepia / 100;
    for (let i = 0; i < data.length; i += 4) {
        let r = data[i];
        let g = data[i + 1];
        let b = data[i + 2];
        if (bright) { r += bright; g += bright; b += bright; }
        if (c) {
            r = contrastFactor * (r - 128) + 128;
            g = contrastFactor * (g - 128) + 128;
            b = contrastFactor * (b - 128) + 128;
        }
        if (sat !== 1 || gray) {
            const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const s = sat * (1 - gray);
            r = luma + (r - luma) * s;
            g = luma + (g - luma) * s;
            b = luma + (b - luma) * s;
        }
        if (sep) {
            const sr = 0.393 * r + 0.769 * g + 0.189 * b;
            const sg = 0.349 * r + 0.686 * g + 0.168 * b;
            const sb = 0.272 * r + 0.534 * g + 0.131 * b;
            r += (sr - r) * sep;
            g += (sg - g) * sep;
            b += (sb - b) * sep;
        }
        if (invert) { r = 255 - r; g = 255 - g; b = 255 - b; }
        data[i] = clampByte(r);
        data[i + 1] = clampByte(g);
        data[i + 2] = clampByte(b);
    }
    return data;
}

function blurLine(src, dst, start, stride, length, radius) {
    const size = radius * 2 + 1;
    for (let channel = 0; channel < 4; channel++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += src[start + Math.min(length - 1, Math.max(0, k)) * stride + channel];
        for (let i = 0; i < length; i++) {
            dst[start + i * stride + channel] = sum / size;
            const out = Math.max(0, i - radius);
            const into = Math.min(length - 1, i + radius + 1);
            sum += src[start + into * stride + channel] - src[start + out * stride + channel];
        }
    }
}

/* Three box passes come close to a Gaussian blur. */
export function boxBlur(data, width, height, radius) {
    const r = Math.round(radius);
    if (r < 1 || !width || !height) return data;
    const temp = new Float32Array(data.length);
    const work = Float32Array.from(data);
    for (let pass = 0; pass < 3; pass++) {
        for (let y = 0; y < height; y++) blurLine(work, temp, y * width * 4, 4, width, r);
        for (let x = 0; x < width; x++) blurLine(temp, work, x * 4, width * 4, height, r);
    }
    for (let i = 0; i < data.length; i++) data[i] = clampByte(Math.round(work[i]));
    return data;
}

export function sharpen(data, width, height, amount) {
    const a = Math.max(0, amount) / 100;
    if (!a) return data;
    const src = Uint8ClampedArray.from(data);
    const at = (x, y, ch) => src[(Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 4 + ch];
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            for (let ch = 0; ch < 3; ch++) {
                const edge = 4 * at(x, y, ch) - at(x - 1, y, ch) - at(x + 1, y, ch) - at(x, y - 1, ch) - at(x, y + 1, ch);
                data[i + ch] = clampByte(src[i + ch] + edge * a);
            }
        }
    }
    return data;
}

const regionOf = (rect, width, height) => {
    const x = Math.max(0, Math.floor(rect.x));
    const y = Math.max(0, Math.floor(rect.y));
    return { x, y, w: Math.min(width - x, Math.ceil(rect.w)), h: Math.min(height - y, Math.ceil(rect.h)) };
};

export function pixelateRegion(data, width, height, rect, block) {
    const { x: rx, y: ry, w: rw, h: rh } = regionOf(rect, width, height);
    const size = Math.max(2, Math.round(block));
    for (let by = ry; by < ry + rh; by += size) {
        for (let bx = rx; bx < rx + rw; bx += size) {
            const bw = Math.min(size, rx + rw - bx);
            const bh = Math.min(size, ry + rh - by);
            const sum = [0, 0, 0, 0];
            for (let y = by; y < by + bh; y++) {
                for (let x = bx; x < bx + bw; x++) {
                    const i = (y * width + x) * 4;
                    for (let ch = 0; ch < 4; ch++) sum[ch] += data[i + ch];
                }
            }
            const count = bw * bh;
            for (let y = by; y < by + bh; y++) {
                for (let x = bx; x < bx + bw; x++) {
                    const i = (y * width + x) * 4;
                    for (let ch = 0; ch < 4; ch++) data[i + ch] = Math.round(sum[ch] / count);
                }
            }
        }
    }
    return data;
}

export function blurRegion(data, width, height, rect, radius) {
    const { x: rx, y: ry, w: rw, h: rh } = regionOf(rect, width, height);
    if (rw < 1 || rh < 1) return data;
    const part = new Uint8ClampedArray(rw * rh * 4);
    for (let y = 0; y < rh; y++) part.set(data.subarray(((ry + y) * width + rx) * 4, ((ry + y) * width + rx + rw) * 4), y * rw * 4);
    boxBlur(part, rw, rh, radius);
    for (let y = 0; y < rh; y++) data.set(part.subarray(y * rw * 4, (y + 1) * rw * 4), ((ry + y) * width + rx) * 4);
    return data;
}

/* Changed pixels show in the highlight colour over a faded copy of the first image. */
export function diffPixels(a, b, { threshold = 16, highlight = [255, 0, 80] } = {}) {
    const out = new Uint8ClampedArray(a.length);
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) {
        const delta = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
        if (delta > threshold) {
            changed++;
            out[i] = highlight[0];
            out[i + 1] = highlight[1];
            out[i + 2] = highlight[2];
        } else {
            const luma = 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];
            const faded = 255 - (255 - luma) * 0.25;
            out[i] = faded;
            out[i + 1] = faded;
            out[i + 2] = faded;
        }
        out[i + 3] = 255;
    }
    const total = a.length / 4;
    return { data: out, changed, total, ratio: total ? changed / total : 0 };
}
