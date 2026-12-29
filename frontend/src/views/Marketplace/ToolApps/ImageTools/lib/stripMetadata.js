import { sniffMime } from './formats';

const ascii = (bytes, start, length) => String.fromCharCode(...bytes.subarray(start, start + length));

function concat(parts) {
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    parts.forEach((part) => { out.set(part, at); at += part.length; });
    return out;
}

/* APP0 (JFIF), the ICC profile in APP2 and APP14 (Adobe colour transform) are kept: dropping them changes colours, not privacy. */
function stripJpeg(bytes) {
    const parts = [bytes.subarray(0, 2)];
    const removed = [];
    let pos = 2;
    while (pos + 4 <= bytes.length) {
        if (bytes[pos] !== 0xff) throw new Error('bad_jpeg');
        const marker = bytes[pos + 1];
        if (marker === 0xda) break;
        const length = (bytes[pos + 2] << 8) | bytes[pos + 3];
        const end = pos + 2 + length;
        if (end > bytes.length) throw new Error('bad_jpeg');
        const body = pos + 4;
        const isApp = marker >= 0xe0 && marker <= 0xef;
        const keep = !(isApp || marker === 0xfe)
            || marker === 0xe0
            || marker === 0xee
            || (marker === 0xe2 && ascii(bytes, body, 11) === 'ICC_PROFILE');
        if (keep) parts.push(bytes.subarray(pos, end));
        else if (marker === 0xe1) removed.push(ascii(bytes, body, 4) === 'Exif' ? 'exif' : 'xmp');
        else if (marker === 0xed) removed.push('iptc');
        else if (marker === 0xfe) removed.push('comment');
        else removed.push('app');
        pos = end;
    }
    parts.push(bytes.subarray(pos));
    return { bytes: concat(parts), removed };
}

const PNG_DROP = { eXIf: 'exif', tEXt: 'text', zTXt: 'text', iTXt: 'text', tIME: 'time' };

function stripPng(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const parts = [bytes.subarray(0, 8)];
    const removed = [];
    let pos = 8;
    while (pos + 12 <= bytes.length) {
        const length = view.getUint32(pos);
        const type = ascii(bytes, pos + 4, 4);
        const end = pos + 12 + length;
        if (end > bytes.length) throw new Error('bad_png');
        if (PNG_DROP[type]) removed.push(type === 'iTXt' && ascii(bytes, pos + 8, 17) === 'XML:com.adobe.xmp' ? 'xmp' : PNG_DROP[type]);
        else parts.push(bytes.subarray(pos, end));
        pos = end;
        if (type === 'IEND') break;
    }
    return { bytes: concat(parts), removed };
}

function stripWebp(bytes) {
    const parts = [];
    const removed = [];
    let pos = 12;
    while (pos + 8 <= bytes.length) {
        const type = ascii(bytes, pos, 4);
        const length = new DataView(bytes.buffer, bytes.byteOffset + pos + 4, 4).getUint32(0, true);
        const end = Math.min(bytes.length, pos + 8 + length + (length % 2));
        if (type === 'EXIF') removed.push('exif');
        else if (type === 'XMP ') removed.push('xmp');
        else {
            const chunk = bytes.slice(pos, end);
            if (type === 'VP8X') chunk[8] &= ~(0x08 | 0x04);
            parts.push(chunk);
        }
        pos = end;
    }
    const body = concat(parts);
    const header = bytes.slice(0, 12);
    new DataView(header.buffer).setUint32(4, body.length + 4, true);
    return { bytes: concat([header, body]), removed };
}

const STRIPPERS = { 'image/jpeg': stripJpeg, 'image/png': stripPng, 'image/webp': stripWebp };

/* Removes metadata without re-encoding the pixels; returns null for a format it cannot rewrite. */
export function stripMetadata(bytes) {
    const format = sniffMime(bytes);
    const strip = STRIPPERS[format];
    if (!strip) return null;
    try {
        return { format, ...strip(bytes) };
    } catch {
        return null;
    }
}
