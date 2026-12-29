import { sniffMime } from './formats';

const IFD0_TAGS = {
    0x010e: 'ImageDescription', 0x010f: 'Make', 0x0110: 'Model', 0x0112: 'Orientation', 0x011a: 'XResolution',
    0x011b: 'YResolution', 0x0128: 'ResolutionUnit', 0x0131: 'Software', 0x0132: 'DateTime', 0x013b: 'Artist',
    0x8298: 'Copyright', 0x8769: 'ExifPointer', 0x8825: 'GpsPointer',
};
const EXIF_TAGS = {
    0x829a: 'ExposureTime', 0x829d: 'FNumber', 0x8822: 'ExposureProgram', 0x8827: 'ISO', 0x9000: 'ExifVersion',
    0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0x9010: 'OffsetTime', 0x9011: 'OffsetTimeOriginal',
    0x9204: 'ExposureBias', 0x9207: 'MeteringMode', 0x9209: 'Flash', 0x920a: 'FocalLength', 0xa001: 'ColorSpace',
    0xa002: 'PixelWidth', 0xa003: 'PixelHeight', 0xa402: 'ExposureMode', 0xa403: 'WhiteBalance',
    0xa405: 'FocalLength35mm', 0xa430: 'OwnerName', 0xa431: 'SerialNumber', 0xa433: 'LensMake', 0xa434: 'LensModel',
};
const GPS_TAGS = {
    0x0001: 'GPSLatitudeRef', 0x0002: 'GPSLatitude', 0x0003: 'GPSLongitudeRef', 0x0004: 'GPSLongitude',
    0x0005: 'GPSAltitudeRef', 0x0006: 'GPSAltitude', 0x0007: 'GPSTimeStamp', 0x0010: 'GPSImgDirectionRef',
    0x0011: 'GPSImgDirection', 0x001d: 'GPSDateStamp',
};
const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
const MAX_ENTRIES = 512;

const ascii = (bytes, start, length) => {
    let out = '';
    for (let i = start; i < start + length && i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
};

function readValue(view, type, count, at, little) {
    const one = (offset) => {
        switch (type) {
            case 1: case 7: return view.getUint8(offset);
            case 3: return view.getUint16(offset, little);
            case 4: return view.getUint32(offset, little);
            case 9: return view.getInt32(offset, little);
            case 5: { const d = view.getUint32(offset + 4, little); return d ? view.getUint32(offset, little) / d : 0; }
            case 10: { const d = view.getInt32(offset + 4, little); return d ? view.getInt32(offset, little) / d : 0; }
            default: return null;
        }
    };
    if (type === 2) {
        let text = '';
        for (let i = 0; i < Math.min(count, 2000) && at + i < view.byteLength; i++) {
            const code = view.getUint8(at + i);
            if (!code) break;
            text += String.fromCharCode(code);
        }
        return text.trim();
    }
    if (type === 7 && count > 4) return `${count} bytes`;
    const values = [];
    for (let i = 0; i < Math.min(count, 64); i++) values.push(one(at + i * TYPE_SIZE[type]));
    if (type === 7) return String.fromCharCode(...values.filter((v) => v >= 32 && v < 127));
    return count === 1 ? values[0] : values;
}

function readIfd(view, tiff, offset, little, names, seen) {
    const out = {};
    const start = tiff + offset;
    if (!offset || seen.has(start) || start + 2 > view.byteLength) return out;
    seen.add(start);
    const count = Math.min(view.getUint16(start, little), MAX_ENTRIES);
    for (let n = 0; n < count; n++) {
        const entry = start + 2 + n * 12;
        if (entry + 12 > view.byteLength) break;
        const tag = view.getUint16(entry, little);
        const type = view.getUint16(entry + 2, little);
        const items = view.getUint32(entry + 4, little);
        const name = names[tag];
        if (!name || !TYPE_SIZE[type]) continue;
        const size = TYPE_SIZE[type] * items;
        const at = size <= 4 ? entry + 8 : tiff + view.getUint32(entry + 8, little);
        if (at + Math.min(size, 64 * 8) > view.byteLength) continue;
        out[name] = readValue(view, type, items, at, little);
    }
    return out;
}

export function parseTiff(bytes, tiff = 0) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (tiff + 8 > view.byteLength) return {};
    const order = ascii(bytes, tiff, 2);
    if (order !== 'II' && order !== 'MM') return {};
    const little = order === 'II';
    if (view.getUint16(tiff + 2, little) !== 42) return {};
    const seen = new Set();
    const ifd0 = readIfd(view, tiff, view.getUint32(tiff + 4, little), little, IFD0_TAGS, seen);
    const exif = typeof ifd0.ExifPointer === 'number' ? readIfd(view, tiff, ifd0.ExifPointer, little, EXIF_TAGS, seen) : {};
    const gps = typeof ifd0.GpsPointer === 'number' ? readIfd(view, tiff, ifd0.GpsPointer, little, GPS_TAGS, seen) : {};
    delete ifd0.ExifPointer;
    delete ifd0.GpsPointer;
    return { ...ifd0, ...exif, ...gps };
}

function scanJpeg(bytes, found) {
    let pos = 2;
    while (pos + 4 <= bytes.length && bytes[pos] === 0xff) {
        const marker = bytes[pos + 1];
        if (marker === 0xda || marker === 0xd9) break;
        if (marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { pos += marker === 0xff ? 1 : 2; continue; }
        const length = (bytes[pos + 2] << 8) | bytes[pos + 3];
        const body = pos + 4;
        if (marker === 0xe1 && ascii(bytes, body, 6) === 'Exif\0\0') found.tiff = body + 6;
        else if (marker === 0xe1 && ascii(bytes, body, 28) === 'http://ns.adobe.com/xap/1.0/') found.xmp = true;
        else if (marker === 0xe2 && ascii(bytes, body, 11) === 'ICC_PROFILE') found.icc = true;
        else if (marker === 0xed) found.iptc = true;
        else if (marker === 0xfe) found.comment = ascii(bytes, body, Math.min(length - 2, 300)).trim();
        pos += 2 + length;
    }
}

function scanPng(bytes, found) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pos = 8;
    while (pos + 8 <= bytes.length) {
        const length = view.getUint32(pos);
        const type = ascii(bytes, pos + 4, 4);
        const body = pos + 8;
        if (type === 'eXIf') found.tiff = body;
        else if (type === 'iCCP') found.icc = true;
        else if (['tEXt', 'zTXt', 'iTXt'].includes(type)) {
            const keyword = ascii(bytes, body, Math.min(length, 79)).split('\0')[0];
            if (keyword === 'XML:com.adobe.xmp') found.xmp = true;
            else found.text.push(keyword);
        } else if (type === 'IEND') break;
        pos = body + length + 4;
    }
}

function scanWebp(bytes, found) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pos = 12;
    while (pos + 8 <= bytes.length) {
        const type = ascii(bytes, pos, 4);
        const length = view.getUint32(pos + 4, true);
        const body = pos + 8;
        if (type === 'EXIF') found.tiff = ascii(bytes, body, 6) === 'Exif\0\0' ? body + 6 : body;
        else if (type === 'XMP ') found.xmp = true;
        else if (type === 'ICCP') found.icc = true;
        pos = body + length + (length % 2);
    }
}

function gpsDecimal(dms, ref) {
    if (!Array.isArray(dms) || dms.length < 3) return null;
    const value = dms[0] + dms[1] / 60 + dms[2] / 3600;
    return Math.round((ref === 'S' || ref === 'W' ? -value : value) * 1e6) / 1e6;
}

export function readMetadata(bytes) {
    const format = sniffMime(bytes);
    const found = { tiff: -1, xmp: false, icc: false, iptc: false, comment: '', text: [] };
    try {
        if (format === 'image/jpeg') scanJpeg(bytes, found);
        else if (format === 'image/png') scanPng(bytes, found);
        else if (format === 'image/webp') scanWebp(bytes, found);
        else if (format === 'image/tiff') found.tiff = 0;
    } catch { /* A damaged file still reports what was read before the damage. */ }
    let tags = {};
    try { tags = found.tiff >= 0 ? parseTiff(bytes, found.tiff) : {}; } catch { tags = {}; }
    const latitude = gpsDecimal(tags.GPSLatitude, tags.GPSLatitudeRef);
    const longitude = gpsDecimal(tags.GPSLongitude, tags.GPSLongitudeRef);
    const gps = latitude !== null && longitude !== null
        ? { latitude, longitude, altitude: typeof tags.GPSAltitude === 'number' ? Math.round((tags.GPSAltitudeRef === 1 ? -1 : 1) * tags.GPSAltitude * 10) / 10 : null }
        : null;
    return {
        format,
        tags,
        gps,
        orientation: typeof tags.Orientation === 'number' ? tags.Orientation : 1,
        has: { exif: found.tiff >= 0 && Object.keys(tags).length > 0, gps: Boolean(gps) || Object.keys(tags).some((key) => key.startsWith('GPS')), xmp: found.xmp, icc: found.icc, iptc: found.iptc, comment: Boolean(found.comment), text: found.text.length > 0 },
        comment: found.comment,
    };
}

const round = (value, digits = 2) => (typeof value === 'number' ? String(Math.round(value * 10 ** digits) / 10 ** digits) : String(value));

export function formatTag(name, value) {
    if (value === null || value === undefined || value === '') return '';
    switch (name) {
        case 'ExposureTime': return value >= 1 ? `${round(value, 1)} s` : `1/${Math.round(1 / value)} s`;
        case 'FNumber': return `f/${round(value, 1)}`;
        case 'FocalLength': case 'FocalLength35mm': return `${round(value, 1)} mm`;
        case 'ExposureBias': return `${value > 0 ? '+' : ''}${round(value, 2)} EV`;
        case 'GPSAltitude': return `${round(value, 1)} m`;
        case 'GPSLatitude': case 'GPSLongitude': case 'GPSTimeStamp':
            return Array.isArray(value) ? value.map((part) => round(part, 4)).join(name === 'GPSTimeStamp' ? ':' : ', ') : round(value);
        default: return Array.isArray(value) ? value.map((part) => round(part)).join(', ') : round(value);
    }
}
