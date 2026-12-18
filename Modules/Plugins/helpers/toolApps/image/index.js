const sharp = require('sharp');
const { readExif } = require('./exif');
const { stripLossless } = require('./strip');

const LIMITS = Object.freeze({ maxSide: 16384, maxPixels: 50 * 1000 * 1000 });

const MIME = Object.freeze({ jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', tiff: 'image/tiff', heif: 'image/heif' });
/* SVG is left out on purpose: it is a document that can point at other files, not pixels. */
const INPUT_FORMATS = Object.freeze(['jpeg', 'png', 'webp', 'gif', 'avif', 'tiff', 'heif']);
const OUTPUT_FORMATS = Object.freeze(['png', 'jpeg', 'webp', 'avif']);
const LOSSY = new Set(['jpeg', 'webp', 'avif']);
const ALPHA = new Set(['png', 'webp', 'avif']);
const POSITIONS = Object.freeze(['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right', 'tile']);

const fail = (message) => Object.assign(new Error(message), { statusCode: 400 });

const open = (buf) => sharp(buf, { limitInputPixels: LIMITS.maxPixels, failOn: 'error' });

const number = (value, { min, max, fallback, label, integer = false }) => {
    if (value === undefined || value === null || value === '') return fallback;
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) throw fail(`${label} must be a number from ${min} to ${max}.`);
    return integer ? Math.round(n) : n;
};

const colour = (value, fallback) => {
    if (value === undefined || value === null || value === '') return fallback;
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(String(value))) throw fail('Colours must be hex, like #ffffff.');
    return String(value);
};

function formatName(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    const name = String(value).toLowerCase().replace(/^image\//, '').replace(/^jpg$/, 'jpeg');
    if (!OUTPUT_FORMATS.includes(name)) throw fail(`Format must be one of ${OUTPUT_FORMATS.join(', ')}.`);
    return name;
}

function assertOutput(width, height) {
    if (!(width >= 1 && height >= 1)) throw fail('The result would have no pixels.');
    if (width > LIMITS.maxSide || height > LIMITS.maxSide || width * height > LIMITS.maxPixels) {
        throw fail(`The result would be ${width} × ${height} pixels, over the limit of ${LIMITS.maxSide} pixels a side and ${LIMITS.maxPixels / 1e6} megapixels.`);
    }
}

async function inspect(buf) {
    let meta;
    try {
        meta = await open(buf).metadata();
    } catch {
        throw fail('The file is not an image this server can read. Send PNG, JPEG, WebP, GIF, AVIF or TIFF.');
    }
    if (!INPUT_FORMATS.includes(meta.format)) throw fail(`${String(meta.format || 'This').toUpperCase()} files are not accepted. Send PNG, JPEG, WebP, GIF, AVIF or TIFF.`);
    if (!meta.width || !meta.height) throw fail('The image has no pixels.');
    const turned = (meta.orientation || 1) >= 5;
    return { meta, width: turned ? meta.height : meta.width, height: turned ? meta.width : meta.height };
}

const sourceFormat = (meta) => (meta.format === 'heif' && meta.compression === 'av1' ? 'avif' : meta.format);
const keepFormat = (meta) => (OUTPUT_FORMATS.includes(sourceFormat(meta)) ? sourceFormat(meta) : 'png');

function encoder(pipeline, format, quality, palette) {
    if (format === 'jpeg') return pipeline.jpeg({ quality, mozjpeg: true });
    if (format === 'webp') return pipeline.webp({ quality });
    if (format === 'avif') return pipeline.avif({ quality });
    return palette ? pipeline.png({ palette: true, quality, compressionLevel: 9, effort: 8 }) : pipeline.png({ compressionLevel: 9 });
}

async function result(pipeline, format, quality = 85, { palette = false } = {}) {
    let data;
    let info;
    try {
        ({ data, info } = await encoder(pipeline, format, quality, palette).toBuffer({ resolveWithObject: true }));
    } catch (e) {
        throw fail(`The image could not be processed: ${e.message}`);
    }
    return { content: data.toString('base64'), mime: MIME[format], format, width: info.width, height: info.height, bytes: data.length };
}

/* Every operation starts upright, so coordinates and sizes mean what the caller sees. */
const upright = (buf) => open(buf).rotate();

/* sharp runs one rotation per pipeline and its own order of steps, so multi-step edits go through lossless raw pixels. */
async function rawStep(pipeline) {
    const { data, info } = await pipeline.raw().toBuffer({ resolveWithObject: true });
    return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels }, limitInputPixels: LIMITS.maxPixels });
}

async function info(buf) {
    const { meta, width, height } = await inspect(buf);
    const exif = readExif(meta.exif);
    return {
        format: sourceFormat(meta),
        mime: MIME[sourceFormat(meta)] || '',
        width,
        height,
        storedWidth: meta.width,
        storedHeight: meta.height,
        orientation: meta.orientation || 1,
        bytes: buf.length,
        channels: meta.channels,
        hasAlpha: Boolean(meta.hasAlpha),
        colourSpace: meta.space,
        density: meta.density || null,
        pages: meta.pages || 1,
        has: { exif: Boolean(meta.exif), gps: Boolean(exif?.gps), xmp: Boolean(meta.xmp), icc: Boolean(meta.icc), iptc: Boolean(meta.iptc) },
        camera: exif ? { make: exif.make || null, model: exif.model || null, lens: exif.lens || null, software: exif.software || null, taken: exif.taken || exif.modified || null, exposureTime: exif.exposureTime || null, fNumber: exif.fNumber || null, iso: exif.iso || null, focalLength: exif.focalLength || null, artist: exif.artist || null, copyright: exif.copyright || null } : null,
        gps: exif?.gps || null,
    };
}

async function resize(buf, args = {}) {
    const { meta, width: srcW, height: srcH } = await inspect(buf);
    const fit = args.fit === undefined ? 'inside' : String(args.fit);
    if (!['inside', 'cover', 'contain', 'fill'].includes(fit)) throw fail('fit must be inside, cover, contain or fill.');
    let width = number(args.width, { min: 1, max: LIMITS.maxSide, fallback: 0, label: 'width', integer: true });
    let height = number(args.height, { min: 1, max: LIMITS.maxSide, fallback: 0, label: 'height', integer: true });
    const percent = number(args.percent, { min: 1, max: 1000, fallback: 0, label: 'percent' });
    if (percent) { width = Math.max(1, Math.round((srcW * percent) / 100)); height = Math.max(1, Math.round((srcH * percent) / 100)); }
    if (!width && !height) throw fail('Give a width, a height or a percent.');
    if (!width) width = Math.max(1, Math.round((height * srcW) / srcH));
    if (!height) height = Math.max(1, Math.round((width * srcH) / srcW));
    const scale = fit === 'inside' ? Math.min(width / srcW, height / srcH) : 1;
    const out = fit === 'inside' ? { width: Math.max(1, Math.round(srcW * scale)), height: Math.max(1, Math.round(srcH * scale)) } : { width, height };
    assertOutput(out.width, out.height);
    const format = formatName(args.format, keepFormat(meta));
    const background = colour(args.background, ALPHA.has(format) ? '#00000000' : '#ffffff');
    let pipeline = upright(buf).resize({ width, height, fit, background });
    if (!ALPHA.has(format)) pipeline = pipeline.flatten({ background: colour(args.background, '#ffffff') });
    return result(pipeline, format, number(args.quality, { min: 1, max: 100, fallback: 85, label: 'quality', integer: true }));
}

async function convert(buf, args = {}) {
    const { width, height } = await inspect(buf);
    assertOutput(width, height);
    const format = formatName(args.format);
    if (!format) throw fail(`Give a format: ${OUTPUT_FORMATS.join(', ')}.`);
    let pipeline = upright(buf);
    if (!ALPHA.has(format)) pipeline = pipeline.flatten({ background: colour(args.background, '#ffffff') });
    return result(pipeline, format, number(args.quality, { min: 1, max: 100, fallback: 90, label: 'quality', integer: true }));
}

async function compress(buf, args = {}) {
    const { meta, width, height } = await inspect(buf);
    const format = formatName(args.format, keepFormat(meta));
    const quality = number(args.quality, { min: 1, max: 100, fallback: 75, label: 'quality', integer: true });
    const maxWidth = number(args.maxWidth, { min: 1, max: LIMITS.maxSide, fallback: 0, label: 'maxWidth', integer: true });
    assertOutput(Math.min(width, maxWidth || width), height);
    let pipeline = upright(buf);
    if (maxWidth && maxWidth < width) pipeline = pipeline.resize({ width: maxWidth });
    if (!ALPHA.has(format)) pipeline = pipeline.flatten({ background: '#ffffff' });
    const out = await result(pipeline, format, quality, { palette: format === 'png' });
    return { ...out, originalBytes: buf.length, savedPercent: Math.round(((buf.length - out.bytes) / buf.length) * 100) };
}

async function rotate(buf, args = {}) {
    const { meta, width, height } = await inspect(buf);
    const angle = number(args.angle, { min: -360, max: 360, fallback: 0, label: 'angle' });
    const rad = (angle * Math.PI) / 180;
    assertOutput(Math.ceil(Math.abs(width * Math.cos(rad)) + Math.abs(height * Math.sin(rad))), Math.ceil(Math.abs(width * Math.sin(rad)) + Math.abs(height * Math.cos(rad))));
    const format = formatName(args.format, keepFormat(meta));
    const background = colour(args.background, ALPHA.has(format) ? '#00000000' : '#ffffff');
    let pipeline = await rawStep(upright(buf));
    if (args.flip || args.flop) pipeline = await rawStep(pipeline.flip(Boolean(args.flip)).flop(Boolean(args.flop)));
    if (angle % 360 !== 0) pipeline = pipeline.rotate(angle, { background });
    if (!ALPHA.has(format)) pipeline = pipeline.flatten({ background: colour(args.background, '#ffffff') });
    return result(pipeline, format, 92);
}

async function crop(buf, args = {}) {
    const { meta, width, height } = await inspect(buf);
    const left = number(args.left, { min: 0, max: width - 1, fallback: 0, label: 'left', integer: true });
    const top = number(args.top, { min: 0, max: height - 1, fallback: 0, label: 'top', integer: true });
    const w = number(args.width, { min: 1, max: width - left, fallback: width - left, label: 'width', integer: true });
    const h = number(args.height, { min: 1, max: height - top, fallback: height - top, label: 'height', integer: true });
    const format = formatName(args.format, keepFormat(meta));
    let pipeline = (await rawStep(upright(buf))).extract({ left, top, width: w, height: h });
    if (!ALPHA.has(format)) pipeline = pipeline.flatten({ background: '#ffffff' });
    return result(pipeline, format, 92);
}

/* A photo that is displayed rotated through its orientation tag is redrawn upright instead, or it would turn sideways. */
async function stripMetadata(buf) {
    const { meta, width, height } = await inspect(buf);
    const format = sourceFormat(meta);
    if ((meta.orientation || 1) === 1) {
        const stripped = stripLossless(buf, format);
        if (stripped) return { content: stripped.data.toString('base64'), mime: MIME[format], format, width, height, bytes: stripped.data.length, removed: [...new Set(stripped.removed)], reencoded: false };
    }
    assertOutput(width, height);
    const out = await result(upright(buf).keepIccProfile(), keepFormat(meta), 95);
    return { ...out, removed: ['exif', 'xmp', 'iptc'].filter((key) => meta[key]), reencoded: true };
}

const escapeXml = (text) => String(text).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);

function anchor(position, box, item, margin) {
    const [v, h] = position === 'center' ? ['center', 'center']
        : position.includes('-') ? position.split('-')
            : ['top', 'bottom'].includes(position) ? [position, 'center'] : ['center', position];
    return {
        left: Math.round(h === 'left' ? margin : h === 'right' ? box.width - item.width - margin : (box.width - item.width) / 2),
        top: Math.round(v === 'top' ? margin : v === 'bottom' ? box.height - item.height - margin : (box.height - item.height) / 2),
    };
}

function textOverlay(box, opts) {
    const size = Math.max(4, Math.round((box.width * opts.fontSize) / 100));
    const textWidth = Math.ceil(size * 0.62 * [...opts.text].length);
    const text = `<text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-weight="700" font-size="${size}" fill="${opts.colour}" fill-opacity="${opts.opacity}">${escapeXml(opts.text)}</text>`;
    if (opts.position === 'tile') {
        const gap = Math.round((box.width * opts.gap) / 100);
        const tw = textWidth + gap;
        const th = Math.round(size * 1.4) + gap;
        return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}"><defs><pattern id="w" width="${tw}" height="${th}" patternUnits="userSpaceOnUse" patternTransform="rotate(${opts.rotation})"><svg width="${tw}" height="${th}">${text}</svg></pattern></defs><rect width="100%" height="100%" fill="url(#w)"/></svg>`);
    }
    const item = { width: textWidth, height: Math.round(size * 1.4) };
    const at = anchor(opts.position, box, item, Math.round((box.width * opts.margin) / 100));
    const cx = at.left + item.width / 2;
    const cy = at.top + item.height / 2;
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}"><g transform="rotate(${opts.rotation} ${cx} ${cy})"><svg x="${at.left}" y="${at.top}" width="${item.width}" height="${item.height}" overflow="visible">${text}</svg></g></svg>`);
}

async function logoOverlay(logoBuf, box, opts) {
    const logo = await inspect(logoBuf);
    const width = Math.max(1, Math.min(box.width, Math.round((box.width * opts.logoScale) / 100)));
    const height = Math.max(1, Math.round((width * logo.height) / logo.width));
    const input = await (await rawStep(upright(logoBuf).resize({ width, height, fit: 'fill' }).ensureAlpha())).linear([1, 1, 1, opts.opacity], [0, 0, 0, 0]).png().toBuffer();
    if (opts.position === 'tile') return { input, tile: true };
    const at = anchor(opts.position, box, { width, height: Math.min(height, box.height) }, Math.round((box.width * opts.margin) / 100));
    return { input, left: Math.max(0, at.left), top: Math.max(0, at.top) };
}

async function watermark(buf, args = {}, logoBuf = null) {
    const { meta, width, height } = await inspect(buf);
    assertOutput(width, height);
    const text = String(args.text || '').slice(0, 200).trim();
    if (!text && !logoBuf) throw fail('Give watermark text or a logo image.');
    const position = args.position === undefined ? 'bottom-right' : String(args.position);
    if (!POSITIONS.includes(position)) throw fail(`position must be one of ${POSITIONS.join(', ')}.`);
    const opts = {
        text,
        position,
        opacity: number(args.opacity, { min: 0, max: 1, fallback: 0.5, label: 'opacity' }),
        fontSize: number(args.fontSize, { min: 1, max: 30, fallback: 5, label: 'fontSize' }),
        colour: colour(args.color, '#ffffff'),
        rotation: number(args.rotation, { min: -90, max: 90, fallback: position === 'tile' ? -30 : 0, label: 'rotation' }),
        margin: number(args.margin, { min: 0, max: 20, fallback: 3, label: 'margin' }),
        gap: number(args.gap, { min: 0, max: 50, fallback: 12, label: 'gap' }),
        logoScale: number(args.logoScale, { min: 1, max: 100, fallback: 20, label: 'logoScale' }),
    };
    const box = { width, height };
    const layer = logoBuf ? await logoOverlay(logoBuf, box, opts) : { input: textOverlay(box, opts), left: 0, top: 0 };
    const format = formatName(args.format, keepFormat(meta));
    let pipeline = (await rawStep(upright(buf))).composite([layer]);
    if (!ALPHA.has(format)) pipeline = pipeline.flatten({ background: '#ffffff' });
    return result(pipeline, format, 92);
}

module.exports = { LIMITS, OUTPUT_FORMATS, POSITIONS, LOSSY, info, resize, convert, compress, rotate, crop, stripMetadata, watermark };
