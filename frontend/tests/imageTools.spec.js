import { describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { sniffMime, renameFile, outputTypeFor, sizeProblem, savings, extFor, MAX_SIDE } from '@/views/Marketplace/ToolApps/ImageTools/lib/formats';
import { resizeTarget, linkedSide, fitInside, clampRect, largestRect, applyRatio, rotatedSize, gridTiles, stackLayout, anchorAt, tileCentres, centreSquare, POSITIONS } from '@/views/Marketplace/ToolApps/ImageTools/lib/geometry';
import { adjustPixels, boxBlur, sharpen, pixelateRegion, blurRegion, diffPixels, isNeutral, NEUTRAL_ADJUSTMENTS } from '@/views/Marketplace/ToolApps/ImageTools/lib/pixels';
import { extractPalette, toHex, toRgb, hexToRgb } from '@/views/Marketplace/ToolApps/ImageTools/lib/palette';
import { readMetadata, parseTiff, formatTag } from '@/views/Marketplace/ToolApps/ImageTools/lib/exif';
import { stripMetadata } from '@/views/Marketplace/ToolApps/ImageTools/lib/stripMetadata';
import { buildIco, webManifest, ICON_SET, ICO_SIZES } from '@/views/Marketplace/ToolApps/ImageTools/lib/icons';
import { bytesToBase64, base64ToBytes, parseImageText, toDataUrl } from '@/views/Marketplace/ToolApps/ImageTools/lib/base64';
import { wrapLines, frameLayout, barFor } from '@/views/Marketplace/ToolApps/ImageTools/lib/textLayout';
import { errorText } from '@/views/Marketplace/ToolApps/ImageTools/lib/useImage';

vi.mock('vue-i18n', async (importOriginal) => ({ ...(await importOriginal()), useI18n: () => ({ t: (key) => key }) }));

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ascii = (text) => Array.from(text, (c) => c.charCodeAt(0));
const u16be = (n) => [(n >> 8) & 0xff, n & 0xff];
const u32be = (n) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const u32le = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
const rgba = (pixels) => Uint8ClampedArray.from(pixels.flat());

/* A little-endian TIFF block with IFD0 and an optional GPS IFD; values that do not fit in four bytes go after the IFDs. */
function tiff(ifd0, gps = []) {
    const bytes = new Uint8Array(2048);
    const view = new DataView(bytes.buffer);
    bytes.set(ascii('II'));
    view.setUint16(2, 42, true);
    view.setUint32(4, 8, true);
    const ifd0Size = 2 + (ifd0.length + (gps.length ? 1 : 0)) * 12 + 4;
    const gpsAt = 8 + ifd0Size;
    let free = gpsAt + (gps.length ? 2 + gps.length * 12 + 4 : 0);
    const encode = ({ type, value }) => {
        if (type === 2) return { count: value.length + 1, data: [...ascii(value), 0] };
        if (type === 3) return { count: 1, data: [value & 0xff, value >> 8, 0, 0] };
        if (type === 4) return { count: 1, data: u32le(value) };
        return { count: value.length, data: value.flatMap(([n, d]) => [...u32le(n), ...u32le(d)]) };
    };
    const write = (at, entries) => {
        view.setUint16(at, entries.length, true);
        entries.forEach((entry, i) => {
            const p = at + 2 + i * 12;
            const { count, data } = encode(entry);
            view.setUint16(p, entry.tag, true);
            view.setUint16(p + 2, entry.type, true);
            view.setUint32(p + 4, count, true);
            if (data.length <= 4) bytes.set(data, p + 8);
            else { view.setUint32(p + 8, free, true); bytes.set(data, free); free += data.length + (data.length % 2); }
        });
    };
    write(8, gps.length ? [...ifd0, { tag: 0x8825, type: 4, value: gpsAt }] : ifd0);
    if (gps.length) write(gpsAt, gps);
    return Array.from(bytes.subarray(0, free));
}

const segment = (marker, body) => [0xff, marker, ...u16be(body.length + 2), ...body];

function jpegWithExif({ orientation = 1 } = {}) {
    const exif = tiff(
        [{ tag: 0x010f, type: 2, value: 'Acme' }, { tag: 0x0110, type: 2, value: 'Field 2' }, { tag: 0x0112, type: 3, value: orientation }],
        [
            { tag: 0x0001, type: 2, value: 'S' },
            { tag: 0x0002, type: 5, value: [[33, 1], [52, 1], [3600, 100]] },
            { tag: 0x0003, type: 2, value: 'E' },
            { tag: 0x0004, type: 5, value: [[151, 1], [12, 1], [0, 1]] },
            { tag: 0x0006, type: 5, value: [[585, 10]] },
        ],
    );
    return Uint8Array.from([
        0xff, 0xd8,
        ...segment(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
        ...segment(0xe1, [...ascii('Exif'), 0, 0, ...exif]),
        ...segment(0xe2, [...ascii('ICC_PROFILE'), 0, 1, 1, 9, 9]),
        ...segment(0xed, ascii('Photoshop 3.0')),
        ...segment(0xfe, ascii('shot on a phone')),
        ...segment(0xda, [1, 2, 3]),
        0x11, 0x22, 0x33, 0xff, 0xd9,
    ]);
}

function pngChunk(type, data) {
    return [...u32be(data.length), ...ascii(type), ...data, 0, 0, 0, 0];
}

function pngWith(...chunks) {
    return Uint8Array.from([...PNG_SIG, ...pngChunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]), ...chunks.flat(), ...pngChunk('IDAT', [1, 2, 3]), ...pngChunk('IEND', [])]);
}

function webpWith(chunks) {
    const body = chunks.flatMap(([type, data]) => [...ascii(type), ...u32le(data.length), ...data, ...(data.length % 2 ? [0] : [])]);
    return Uint8Array.from([...ascii('RIFF'), ...u32le(body.length + 4), ...ascii('WEBP'), ...body]);
}

describe('formats', () => {
    it('recognises images by their first bytes, not their name', () => {
        expect(sniffMime(Uint8Array.from(PNG_SIG))).toBe('image/png');
        expect(sniffMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
        expect(sniffMime(Uint8Array.from(ascii('GIF89a')))).toBe('image/gif');
        expect(sniffMime(webpWith([]))).toBe('image/webp');
        expect(sniffMime(Uint8Array.from([0, 0, 0, 0x1c, ...ascii('ftypavif')]))).toBe('image/avif');
        expect(sniffMime(Uint8Array.from(ascii('<?xml version="1.0"?>\n<svg xmlns="x">')))).toBe('image/svg+xml');
        expect(sniffMime(Uint8Array.from(ascii('hello world')))).toBe('');
        expect(sniffMime(Uint8Array.from([1]))).toBe('');
    });

    it('names results and keeps a format a canvas can write', () => {
        expect(renameFile('C:\\shots\\holiday.photo.JPG', 'small', 'image/jpeg')).toBe('holiday.photo_small.jpg');
        expect(renameFile('logo.png', '', 'image/webp')).toBe('logo.webp');
        expect(extFor('image/svg+xml')).toBe('svg');
        expect(outputTypeFor('image/jpeg')).toBe('image/jpeg');
        expect(outputTypeFor('image/jpeg', { needsAlpha: true })).toBe('image/png');
        expect(outputTypeFor('image/gif')).toBe('image/png');
        expect(outputTypeFor('image/avif')).toBe('image/png');
        expect(outputTypeFor('image/webp', { needsAlpha: true })).toBe('image/webp');
    });

    it('refuses empty and oversized results', () => {
        expect(sizeProblem(100, 100)).toBe('');
        expect(sizeProblem(0, 10)).toBe('empty');
        expect(sizeProblem(MAX_SIDE + 1, 10)).toBe('too_large');
        expect(sizeProblem(10000, 10000)).toBe('too_large');
        expect(savings(1000, 250)).toBe(75);
        expect(savings(1000, 1500)).toBe(-50);
        expect(savings(0, 10)).toBe(0);
    });
});

describe('geometry', () => {
    const src = { width: 400, height: 200 };

    it('works out resize targets in pixels and percent', () => {
        expect(resizeTarget(src, { mode: 'percent', percent: 50 })).toEqual({ width: 200, height: 100 });
        expect(resizeTarget(src, { width: 100 })).toEqual({ width: 100, height: 50 });
        expect(resizeTarget(src, { height: 50 })).toEqual({ width: 100, height: 50 });
        expect(resizeTarget(src, { width: 100, height: 300, lock: false })).toEqual({ width: 100, height: 300 });
        expect(resizeTarget(src, {})).toEqual(src);
        expect(resizeTarget(src, { mode: 'percent', percent: 0.01 })).toEqual({ width: 1, height: 1 });
        expect(linkedSide(src, 200, 'width')).toBe(100);
        expect(linkedSide(src, 50, 'height')).toBe(100);
        expect(linkedSide(src, '', 'height')).toBe(0);
    });

    it('fits inside a box without enlarging', () => {
        expect(fitInside(src, 100, 0)).toEqual({ width: 100, height: 50 });
        expect(fitInside(src, 1000, 1000)).toEqual(src);
        expect(fitInside(src, 300, 50)).toEqual({ width: 100, height: 50 });
    });

    it('keeps crop boxes inside the image and to a ratio', () => {
        expect(clampRect({ x: -10, y: 190, w: 50, h: 50 }, 400, 200)).toEqual({ x: 0, y: 150, w: 50, h: 50 });
        expect(clampRect({ x: 0, y: 0, w: 900, h: 0 }, 400, 200)).toEqual({ x: 0, y: 0, w: 400, h: 1 });
        expect(largestRect(400, 200, 1)).toEqual({ x: 100, y: 0, w: 200, h: 200 });
        expect(largestRect(400, 200, 0)).toEqual({ x: 0, y: 0, w: 400, h: 200 });
        const square = applyRatio({ x: 0, y: 0, w: 400, h: 200 }, 1, 400, 200);
        expect(square.w).toBe(square.h);
        expect(square.h).toBeLessThanOrEqual(200);
        expect(applyRatio({ x: 10, y: 10, w: 50, h: 20 }, 0, 400, 200)).toEqual({ x: 10, y: 10, w: 50, h: 20 });
    });

    it('sizes rotated canvases', () => {
        expect(rotatedSize(400, 200, 90)).toEqual({ width: 200, height: 400 });
        expect(rotatedSize(400, 200, 180)).toEqual({ width: 400, height: 200 });
        expect(rotatedSize(100, 100, 45)).toEqual({ width: 141, height: 141 });
    });

    it('cuts a grid whose tiles cover every pixel once', () => {
        const tiles = gridTiles(101, 50, 2, 3);
        expect(tiles).toHaveLength(6);
        expect(tiles.reduce((sum, tile) => sum + tile.w * tile.h, 0)).toBe(101 * 50);
        expect(tiles[5]).toMatchObject({ row: 2, col: 3, x: 67, w: 34 });
        expect(gridTiles(10, 10, 0, 99)).toHaveLength(10);
    });

    it('lays images out side by side or stacked', () => {
        const sizes = [{ width: 100, height: 50 }, { width: 50, height: 100 }];
        expect(stackLayout(sizes, { gap: 10, align: 'start' })).toEqual({ width: 160, height: 100, items: [{ x: 0, y: 0, w: 100, h: 50 }, { x: 110, y: 0, w: 50, h: 100 }] });
        expect(stackLayout(sizes, { align: 'center' }).items[0].y).toBe(25);
        expect(stackLayout(sizes, { align: 'end' }).items[0].y).toBe(50);
        expect(stackLayout(sizes, { match: true })).toMatchObject({ width: 250, height: 100 });
        expect(stackLayout(sizes, { direction: 'vertical', match: true })).toMatchObject({ width: 100, height: 250 });
        expect(stackLayout([])).toEqual({ width: 0, height: 0, items: [] });
    });

    it('places items at nine positions and tiles them', () => {
        const box = { width: 100, height: 80 };
        const item = { width: 20, height: 10 };
        expect(POSITIONS).toHaveLength(9);
        expect(anchorAt('top-left', box, item, 5)).toEqual({ x: 5, y: 5 });
        expect(anchorAt('bottom-right', box, item, 5)).toEqual({ x: 75, y: 65 });
        expect(anchorAt('center', box, item)).toEqual({ x: 40, y: 35 });
        expect(anchorAt('top', box, item)).toEqual({ x: 40, y: 0 });
        expect(anchorAt('left', box, item)).toEqual({ x: 0, y: 35 });
        const centres = tileCentres(box, item, 10);
        expect(centres.length).toBeGreaterThan(9);
        expect(centres.some((c) => c.x < 10 && c.y < 10)).toBe(true);
        expect(centreSquare(src)).toEqual({ x: 100, y: 0, w: 200, h: 200 });
    });
});

describe('pixels', () => {
    it('leaves pixels alone with neutral settings', () => {
        const data = rgba([[10, 20, 30, 255], [200, 100, 50, 128]]);
        expect(Array.from(adjustPixels(data.slice(), NEUTRAL_ADJUSTMENTS))).toEqual(Array.from(data));
        expect(isNeutral(NEUTRAL_ADJUSTMENTS)).toBe(true);
        expect(isNeutral({ ...NEUTRAL_ADJUSTMENTS, sepia: 10 })).toBe(false);
    });

    it('brightens, inverts, greys and tints', () => {
        expect(Array.from(adjustPixels(rgba([[100, 100, 100, 255]]), { brightness: 100 }))).toEqual([255, 255, 255, 255]);
        expect(Array.from(adjustPixels(rgba([[10, 20, 30, 77]]), { invert: true }))).toEqual([245, 235, 225, 77]);
        const [r, g, b] = adjustPixels(rgba([[255, 0, 0, 255]]), { grayscale: 100 });
        expect(r).toBe(g);
        expect(g).toBe(b);
        const [sr, sg, sb] = adjustPixels(rgba([[128, 128, 128, 255]]), { sepia: 100 });
        expect(sr).toBeGreaterThan(sg);
        expect(sg).toBeGreaterThan(sb);
        const [cr] = adjustPixels(rgba([[200, 200, 200, 255]]), { contrast: 50 });
        expect(cr).toBeGreaterThan(200);
        const [lr] = adjustPixels(rgba([[200, 100, 100, 255]]), { saturation: -100 });
        expect(lr).toBeLessThan(200);
    });

    it('blurs, sharpens and pixelates', () => {
        const width = 5;
        const data = new Uint8ClampedArray(width * width * 4);
        data[(2 * width + 2) * 4] = 255;
        const blurred = boxBlur(data.slice(), width, width, 1);
        expect(blurred[(2 * width + 2) * 4]).toBeLessThan(255);
        expect(blurred[(2 * width + 1) * 4]).toBeGreaterThan(0);
        expect(boxBlur(data.slice(), width, width, 0)).toEqual(data);
        const flat = new Uint8ClampedArray(9 * 4).fill(100);
        expect(Array.from(sharpen(flat.slice(), 3, 3, 80))).toEqual(Array.from(flat));
        const edge = rgba([[0, 0, 0, 255], [200, 200, 200, 255], [0, 0, 0, 255]]);
        expect(sharpen(edge, 3, 1, 100)[4]).toBe(255);
        const block = rgba([[0, 0, 0, 255], [100, 100, 100, 255], [0, 0, 0, 255], [100, 100, 100, 255]]);
        expect(Array.from(pixelateRegion(block, 2, 2, { x: 0, y: 0, w: 2, h: 2 }, 2)).slice(0, 4)).toEqual([50, 50, 50, 255]);
        const strip = new Uint8ClampedArray(6 * 1 * 4);
        strip[0] = 255;
        blurRegion(strip, 6, 1, { x: 3, y: 0, w: 3, h: 1 }, 2);
        expect(strip[0]).toBe(255);
    });

    it('measures the difference between two images', () => {
        const a = rgba([[0, 0, 0, 255], [10, 10, 10, 255]]);
        const b = rgba([[0, 0, 0, 255], [200, 10, 10, 255]]);
        const diff = diffPixels(a, b, { threshold: 16, highlight: [1, 2, 3] });
        expect(diff).toMatchObject({ changed: 1, total: 2, ratio: 0.5 });
        expect(Array.from(diff.data.slice(4, 8))).toEqual([1, 2, 3, 255]);
        expect(diffPixels(a, a).changed).toBe(0);
    });
});

describe('palette', () => {
    it('finds the main colours by share and skips see-through pixels', () => {
        const pixels = [...Array(60).fill([250, 0, 0, 255]), ...Array(30).fill([0, 0, 250, 255]), ...Array(10).fill([0, 255, 0, 0])];
        const palette = extractPalette(rgba(pixels), 2);
        expect(palette.map((c) => c.hex)).toEqual(['#fa0000', '#0000fa']);
        expect(palette[0].share).toBeCloseTo(2 / 3, 2);
        expect(palette[0].rgb).toBe('rgb(250, 0, 0)');
        expect(extractPalette(rgba([[1, 2, 3, 0]]), 3)).toEqual([]);
        expect(extractPalette(rgba(pixels), 2)).toEqual(palette);
    });

    it('formats and parses colours', () => {
        expect(toHex({ r: 255, g: 15, b: 0 })).toBe('#ff0f00');
        expect(toRgb({ r: 1.4, g: 2.6, b: 3 })).toBe('rgb(1, 3, 3)');
        expect(hexToRgb('#abc')).toEqual({ r: 170, g: 187, b: 204 });
        expect(hexToRgb('nope')).toBeNull();
    });
});

describe('metadata', () => {
    it('reads camera fields, location and the other blocks of a JPEG', () => {
        const meta = readMetadata(jpegWithExif({ orientation: 6 }));
        expect(meta.format).toBe('image/jpeg');
        expect(meta.tags).toMatchObject({ Make: 'Acme', Model: 'Field 2', Orientation: 6, GPSLatitudeRef: 'S' });
        expect(meta.gps).toEqual({ latitude: -33.876667, longitude: 151.2, altitude: 58.5 });
        expect(meta.orientation).toBe(6);
        expect(meta.has).toMatchObject({ exif: true, gps: true, icc: true, iptc: true, comment: true, xmp: false });
        expect(meta.comment).toBe('shot on a phone');
    });

    it('reads PNG and WebP metadata blocks', () => {
        const exif = tiff([{ tag: 0x0131, type: 2, value: 'Editor 9' }]);
        const png = readMetadata(pngWith(pngChunk('eXIf', exif), pngChunk('tEXt', [...ascii('Author'), 0, ...ascii('me')]), pngChunk('iTXt', [...ascii('XML:com.adobe.xmp'), 0])));
        expect(png.tags).toEqual({ Software: 'Editor 9' });
        expect(png.has).toMatchObject({ exif: true, text: true, xmp: true, gps: false });
        const webp = readMetadata(webpWith([['VP8X', [0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0]], ['EXIF', [...ascii('Exif'), 0, 0, ...exif]], ['XMP ', [1]]]));
        expect(webp.tags.Software).toBe('Editor 9');
        expect(webp.has.xmp).toBe(true);
    });

    it('survives files without metadata and broken blocks', () => {
        expect(readMetadata(pngWith()).has.exif).toBe(false);
        expect(readMetadata(Uint8Array.from(ascii('not an image at all'))).format).toBe('');
        expect(parseTiff(Uint8Array.from(ascii('XXXXXXXXXXXX')))).toEqual({});
        const broken = Uint8Array.from([0xff, 0xd8, ...segment(0xe1, [...ascii('Exif'), 0, 0, ...ascii('II'), 42, 0, 0xff, 0xff, 0, 0])]);
        expect(readMetadata(broken).tags).toEqual({});
    });

    it('formats camera values for people', () => {
        expect(formatTag('ExposureTime', 0.004)).toBe('1/250 s');
        expect(formatTag('ExposureTime', 2)).toBe('2 s');
        expect(formatTag('FNumber', 2.8)).toBe('f/2.8');
        expect(formatTag('FocalLength', 35)).toBe('35 mm');
        expect(formatTag('ExposureBias', 0.33333)).toBe('+0.33 EV');
        expect(formatTag('GPSLatitude', [33, 52, 36])).toBe('33, 52, 36');
        expect(formatTag('Make', '')).toBe('');
    });
});

describe('removing metadata', () => {
    it('drops camera data, captions and comments from a JPEG but keeps its colour profile and pixels', () => {
        const source = jpegWithExif();
        const out = stripMetadata(source);
        expect(out.format).toBe('image/jpeg');
        expect(out.removed).toEqual(['exif', 'iptc', 'comment']);
        const meta = readMetadata(out.bytes);
        expect(meta.has).toMatchObject({ exif: false, gps: false, icc: true, comment: false, iptc: false });
        expect(Array.from(out.bytes.slice(-5))).toEqual([0x11, 0x22, 0x33, 0xff, 0xd9]);
    });

    it('drops PNG text and EXIF chunks', () => {
        const clean = pngWith();
        const out = stripMetadata(pngWith(pngChunk('eXIf', tiff([{ tag: 0x0131, type: 2, value: 'x' }])), pngChunk('tEXt', ascii('a\0b')), pngChunk('tIME', [0, 0, 0, 0, 0, 0, 0])));
        expect(out.removed).toEqual(['exif', 'text', 'time']);
        expect(Array.from(out.bytes)).toEqual(Array.from(clean));
    });

    it('drops WebP EXIF and XMP chunks, clears their flags and fixes the file size', () => {
        const out = stripMetadata(webpWith([['VP8X', [0x2c, 0, 0, 0, 0, 0, 0, 0, 0, 0]], ['VP8 ', [1, 2, 3]], ['EXIF', [1, 2]], ['XMP ', [3]]]));
        expect(out.removed).toEqual(['exif', 'xmp']);
        expect(out.bytes[20] & 0x0c).toBe(0);
        expect(out.bytes[20] & 0x20).toBe(0x20);
        const view = new DataView(out.bytes.buffer);
        expect(view.getUint32(4, true)).toBe(out.bytes.length - 8);
        expect(readMetadata(out.bytes).has.exif).toBe(false);
    });

    it('declines formats and files it cannot rewrite', () => {
        expect(stripMetadata(Uint8Array.from(ascii('GIF89a-----')))).toBeNull();
        expect(stripMetadata(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]))).toBeNull();
    });
});

describe('icons', () => {
    it('packs PNG images into an ICO file', () => {
        const images = [{ size: 16, bytes: Uint8Array.from([1, 2, 3]) }, { size: 256, bytes: Uint8Array.from([4, 5]) }];
        const ico = buildIco(images);
        const view = new DataView(ico.buffer);
        expect([view.getUint16(0, true), view.getUint16(2, true), view.getUint16(4, true)]).toEqual([0, 1, 2]);
        expect([ico[6], ico[7], ico[22], ico[23]]).toEqual([16, 16, 0, 0]);
        expect(view.getUint32(6 + 8, true)).toBe(3);
        expect(view.getUint32(6 + 12, true)).toBe(38);
        expect(view.getUint32(22 + 12, true)).toBe(41);
        expect(Array.from(ico.slice(38))).toEqual([1, 2, 3, 4, 5]);
    });

    it('lists the icon set and writes a manifest', () => {
        expect(ICO_SIZES).toEqual([16, 32, 48]);
        expect(ICON_SET.map((entry) => entry.size)).toContain(180);
        const manifest = JSON.parse(webManifest('Site', '#123456'));
        expect(manifest).toMatchObject({ name: 'Site', theme_color: '#123456' });
        expect(manifest.icons).toHaveLength(2);
    });
});

describe('base64', () => {
    it('round-trips bytes', () => {
        const bytes = Uint8Array.from({ length: 70000 }, (_, i) => i % 256);
        expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
        expect(Array.from(base64ToBytes('AQID\n'))).toEqual([1, 2, 3]);
        expect(Array.from(base64ToBytes('-_8'))).toEqual([251, 255]);
    });

    it('reads data URLs and bare Base64 by their bytes', () => {
        const png = bytesToBase64(pngWith());
        expect(parseImageText(`data:image/jpeg;base64,${png}`)).toMatchObject({ mime: 'image/png', declared: 'image/jpeg' });
        expect(parseImageText(`  ${png}  `).mime).toBe('image/png');
        expect(toDataUrl('image/png', 'AAAA')).toBe('data:image/png;base64,AAAA');
    });

    it('explains what is wrong with bad input', () => {
        expect(() => parseImageText('%%%')).toThrow('bad_base64');
        expect(() => parseImageText('data:image/png,abc')).toThrow('not_base64');
        expect(() => parseImageText(bytesToBase64(Uint8Array.from(ascii('plain text'))))).toThrow('not_image');
        expect(() => base64ToBytes('')).toThrow('bad_base64');
    });
});

describe('text layout', () => {
    const measure = (text) => text.length * 10;

    it('wraps words and breaks words that are too long', () => {
        expect(wrapLines('one two three', 70, measure)).toEqual(['one two', 'three']);
        expect(wrapLines('abcdefghij', 40, measure)).toEqual(['abcd', 'efgh', 'ij']);
        expect(wrapLines('top\n\nbottom', 100, measure)).toEqual(['top', '', 'bottom']);
        expect(wrapLines('', 100, measure)).toEqual([]);
    });

    it('lays out a framed screenshot', () => {
        const layout = frameLayout({ width: 800, height: 600 }, { style: 'browser', padding: 40 });
        expect(layout.bar).toBe(barFor(800));
        expect(layout).toMatchObject({ width: 880, height: 680 + layout.bar, content: { x: 40, y: 40 + layout.bar } });
        expect(frameLayout({ width: 800, height: 600 }, { style: 'none', padding: 0 })).toMatchObject({ width: 800, height: 600, bar: 0 });
        expect(frameLayout({ width: 100, height: 100 }, { barHeight: 7 }).bar).toBe(7);
    });
});

describe('error text', () => {
    it('maps known problems to messages and wraps others', () => {
        const t = (key, args) => `${key}${args && Object.keys(args).length ? JSON.stringify(args) : ''}`;
        expect(errorText(t, { code: 'too_large' })).toBe('ImageTools.too_large{"max":50,"side":16384}');
        expect(errorText(t, { code: 'unreadable' })).toBe('ImageTools.unreadable');
        expect(errorText(t, new Error('boom'))).toBe('ToolApps.error_prefix{"message":"boom"}');
        expect(errorText(t, null)).toBe('');
    });
});

describe('Image Tools app', () => {
    const global = { mocks: { $t: (key, args) => (args ? `${key} ${JSON.stringify(args)}` : key) } };

    it('lists twenty tools in known categories, each opening its own page with a picker', async () => {
        const { default: ImageToolsApp } = await import('@/views/Marketplace/ToolApps/ImageTools/ImageToolsApp.vue');
        const wrapper = mount(ImageToolsApp, { global });
        const shell = wrapper.findComponent({ name: 'ToolAppShell' });
        const tools = shell.props('tools');
        const categories = shell.props('categories').map((cat) => cat.key);
        expect(tools).toHaveLength(20);
        expect(new Set(tools.map((tool) => tool.id)).size).toBe(20);
        tools.forEach((tool) => {
            expect(categories).toContain(tool.category);
            expect(tool.name).toBe(`ImageTools.tool_${tool.id}`);
        });
        for (const tool of tools) {
            const { default: Tool } = await tool.component();
            const page = mount(Tool, { global });
            await flushPromises();
            expect(page.find('[data-test="tool-drop"]').exists()).toBe(true);
            page.unmount();
        }
    }, 120000);
});
