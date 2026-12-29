/* Removes metadata blocks without decoding the pixels, so a JPEG loses no quality. Mirrors
   frontend/src/views/Marketplace/ToolApps/ImageTools/lib/stripMetadata.js, which the browser build cannot import from here. */

function stripJpeg(buf) {
    if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('not jpeg');
    const parts = [buf.subarray(0, 2)];
    const removed = [];
    let pos = 2;
    while (pos + 4 <= buf.length) {
        if (buf[pos] !== 0xff) throw new Error('bad jpeg');
        const marker = buf[pos + 1];
        if (marker === 0xda) break;
        const end = pos + 2 + buf.readUInt16BE(pos + 2);
        if (end > buf.length) throw new Error('bad jpeg');
        const isApp = marker >= 0xe0 && marker <= 0xef;
        const keep = !(isApp || marker === 0xfe) || marker === 0xe0 || marker === 0xee
            || (marker === 0xe2 && buf.toString('latin1', pos + 4, pos + 15) === 'ICC_PROFILE');
        if (keep) parts.push(buf.subarray(pos, end));
        else removed.push(marker === 0xe1 ? (buf.toString('latin1', pos + 4, pos + 8) === 'Exif' ? 'exif' : 'xmp') : marker === 0xed ? 'iptc' : marker === 0xfe ? 'comment' : 'app');
        pos = end;
    }
    parts.push(buf.subarray(pos));
    return { data: Buffer.concat(parts), removed };
}

const PNG_DROP = { eXIf: 'exif', tEXt: 'text', zTXt: 'text', iTXt: 'text', tIME: 'time' };

function stripPng(buf) {
    if (buf.toString('latin1', 1, 4) !== 'PNG') throw new Error('not png');
    const parts = [buf.subarray(0, 8)];
    const removed = [];
    let pos = 8;
    while (pos + 12 <= buf.length) {
        const length = buf.readUInt32BE(pos);
        const type = buf.toString('latin1', pos + 4, pos + 8);
        const end = pos + 12 + length;
        if (end > buf.length) throw new Error('bad png');
        if (PNG_DROP[type]) removed.push(type === 'iTXt' && buf.toString('latin1', pos + 8, pos + 25) === 'XML:com.adobe.xmp' ? 'xmp' : PNG_DROP[type]);
        else parts.push(buf.subarray(pos, end));
        pos = end;
        if (type === 'IEND') break;
    }
    return { data: Buffer.concat(parts), removed };
}

function stripWebp(buf) {
    if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') throw new Error('not webp');
    const parts = [];
    const removed = [];
    let pos = 12;
    while (pos + 8 <= buf.length) {
        const type = buf.toString('latin1', pos, pos + 4);
        const length = buf.readUInt32LE(pos + 4);
        const end = Math.min(buf.length, pos + 8 + length + (length % 2));
        if (type === 'EXIF') removed.push('exif');
        else if (type === 'XMP ') removed.push('xmp');
        else {
            const chunk = Buffer.from(buf.subarray(pos, end));
            if (type === 'VP8X') chunk[8] &= ~(0x08 | 0x04);
            parts.push(chunk);
        }
        pos = end;
    }
    const body = Buffer.concat(parts);
    const header = Buffer.from(buf.subarray(0, 12));
    header.writeUInt32LE(body.length + 4, 4);
    return { data: Buffer.concat([header, body]), removed };
}

const STRIPPERS = { jpeg: stripJpeg, png: stripPng, webp: stripWebp };

function stripLossless(buf, format) {
    const strip = STRIPPERS[format];
    if (!strip) return null;
    try { return strip(buf); } catch { return null; }
}

module.exports = { stripLossless };
