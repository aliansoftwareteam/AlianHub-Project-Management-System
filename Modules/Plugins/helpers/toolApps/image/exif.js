/* Reads the handful of EXIF fields an agent asks about from the block sharp returns as metadata.exif. */
const IFD0 = { 0x010f: 'make', 0x0110: 'model', 0x0112: 'orientation', 0x0131: 'software', 0x0132: 'modified', 0x013b: 'artist', 0x8298: 'copyright', 0x8769: 'exifPointer', 0x8825: 'gpsPointer' };
const EXIF = { 0x829a: 'exposureTime', 0x829d: 'fNumber', 0x8827: 'iso', 0x9003: 'taken', 0x920a: 'focalLength', 0xa434: 'lens' };
const GPS = { 0x0001: 'latRef', 0x0002: 'lat', 0x0003: 'lonRef', 0x0004: 'lon', 0x0005: 'altRef', 0x0006: 'alt' };
const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

function value(buf, type, count, at, le) {
    const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
    const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
    const one = (o) => {
        if (type === 3) return u16(o);
        if (type === 4) return u32(o);
        if (type === 5) { const d = u32(o + 4); return d ? u32(o) / d : 0; }
        return buf[o];
    };
    if (type === 2) return buf.toString('latin1', at, Math.min(buf.length, at + count)).replace(/\0[\s\S]*$/, '').trim();
    const values = [];
    for (let i = 0; i < Math.min(count, 8); i++) values.push(one(at + i * SIZE[type]));
    return count === 1 ? values[0] : values;
}

function ifd(buf, base, offset, le, names, seen) {
    const out = {};
    const start = base + offset;
    if (!offset || seen.has(start) || start + 2 > buf.length) return out;
    seen.add(start);
    const count = Math.min(le ? buf.readUInt16LE(start) : buf.readUInt16BE(start), 512);
    for (let n = 0; n < count; n++) {
        const entry = start + 2 + n * 12;
        if (entry + 12 > buf.length) break;
        const tag = le ? buf.readUInt16LE(entry) : buf.readUInt16BE(entry);
        const type = le ? buf.readUInt16LE(entry + 2) : buf.readUInt16BE(entry + 2);
        const items = le ? buf.readUInt32LE(entry + 4) : buf.readUInt32BE(entry + 4);
        if (!names[tag] || !SIZE[type]) continue;
        const size = SIZE[type] * items;
        const at = size <= 4 ? entry + 8 : base + (le ? buf.readUInt32LE(entry + 8) : buf.readUInt32BE(entry + 8));
        if (at + Math.min(size, 64) > buf.length) continue;
        out[names[tag]] = value(buf, type, items, at, le);
    }
    return out;
}

const decimal = (dms, ref) => (Array.isArray(dms) && dms.length >= 3
    ? Math.round((dms[0] + dms[1] / 60 + dms[2] / 3600) * (ref === 'S' || ref === 'W' ? -1 : 1) * 1e6) / 1e6
    : null);

function readExif(block) {
    if (!Buffer.isBuffer(block) || block.length < 8) return null;
    const base = block.toString('latin1', 0, 6) === 'Exif\0\0' ? 6 : 0;
    const order = block.toString('latin1', base, base + 2);
    if (order !== 'II' && order !== 'MM') return null;
    const le = order === 'II';
    try {
        const seen = new Set();
        const first = ifd(block, base, le ? block.readUInt32LE(base + 4) : block.readUInt32BE(base + 4), le, IFD0, seen);
        const exif = ifd(block, base, first.exifPointer, le, EXIF, seen);
        const gps = ifd(block, base, first.gpsPointer, le, GPS, seen);
        delete first.exifPointer;
        delete first.gpsPointer;
        const latitude = decimal(gps.lat, gps.latRef);
        const longitude = decimal(gps.lon, gps.lonRef);
        return {
            ...first,
            ...exif,
            gps: latitude !== null && longitude !== null
                ? { latitude, longitude, altitude: typeof gps.alt === 'number' ? Math.round(gps.alt * (gps.altRef === 1 ? -10 : 10)) / 10 : null }
                : null,
        };
    } catch {
        return null;
    }
}

module.exports = { readExif };
