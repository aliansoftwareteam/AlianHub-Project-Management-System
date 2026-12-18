const hex2 = (value) => Math.round(value).toString(16).padStart(2, '0');

export const toHex = ({ r, g, b }) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;
export const toRgb = ({ r, g, b }) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;

export function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    const full = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
    return { r: parseInt(full.slice(0, 2), 16), g: parseInt(full.slice(2, 4), 16), b: parseInt(full.slice(4, 6), 16) };
}

const distance = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

function samplePixels(data, maxSamples) {
    const pixels = [];
    const total = data.length / 4;
    const step = Math.max(1, Math.floor(total / maxSamples));
    for (let p = 0; p < total; p += step) {
        const i = p * 4;
        if (data[i + 3] >= 128) pixels.push([data[i], data[i + 1], data[i + 2]]);
    }
    return pixels;
}

/* Farthest-point seeding keeps it deterministic, so the same image always gives the same palette. */
function seed(pixels, count) {
    const mean = [0, 1, 2].map((ch) => pixels.reduce((sum, px) => sum + px[ch], 0) / pixels.length);
    const centres = [];
    let first = pixels[0];
    for (const px of pixels) if (distance(px, mean) < distance(first, mean)) first = px;
    centres.push(first.slice());
    const nearest = pixels.map((px) => distance(px, first));
    while (centres.length < count) {
        let far = 0;
        for (let i = 1; i < pixels.length; i++) if (nearest[i] > nearest[far]) far = i;
        if (nearest[far] === 0) break;
        centres.push(pixels[far].slice());
        for (let i = 0; i < pixels.length; i++) nearest[i] = Math.min(nearest[i], distance(pixels[i], pixels[far]));
    }
    return centres;
}

export function extractPalette(data, count = 6, { maxSamples = 20000, iterations = 12 } = {}) {
    const pixels = samplePixels(data, maxSamples);
    if (!pixels.length) return [];
    const centres = seed(pixels, Math.max(1, Math.min(16, count)));
    const assign = new Int32Array(pixels.length);
    for (let round = 0; round < iterations; round++) {
        const sums = centres.map(() => [0, 0, 0, 0]);
        pixels.forEach((px, i) => {
            let pick = 0;
            let low = Infinity;
            centres.forEach((centre, c) => {
                const d = distance(px, centre);
                if (d < low) { low = d; pick = c; }
            });
            assign[i] = pick;
            sums[pick][0] += px[0];
            sums[pick][1] += px[1];
            sums[pick][2] += px[2];
            sums[pick][3]++;
        });
        let moved = false;
        sums.forEach((sum, c) => {
            if (!sum[3]) return;
            const next = [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]];
            if (distance(next, centres[c]) > 0.25) moved = true;
            centres[c] = next;
        });
        if (!moved) break;
    }
    const counts = centres.map(() => 0);
    assign.forEach((c) => { counts[c]++; });
    return centres
        .map((centre, c) => {
            const colour = { r: Math.round(centre[0]), g: Math.round(centre[1]), b: Math.round(centre[2]) };
            return { ...colour, hex: toHex(colour), rgb: toRgb(colour), share: counts[c] / pixels.length };
        })
        .filter((entry) => entry.share > 0)
        .sort((a, b) => b.share - a.share);
}
