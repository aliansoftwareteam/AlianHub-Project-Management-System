const mongoose = require('mongoose');

/* Stored as JSON, with the types callers compare by marked, so a value read from Redis is what a value read from
 * memory is: a Date stays a Date, an id an ObjectId. A stored object that itself has the mark is wrapped. */
const MARK = '$ah';

const isObjectId = (value) => Boolean(value) && value._bsontype === 'ObjectId' && typeof value.toHexString === 'function';
const isPlain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/* A Map field of a document reads as a Map and is written to JSON as an object, and callers use both. */
class DocumentMap extends Map {
    toJSON() {
        return Object.fromEntries(this);
    }
}

const readEntries = (entries) => entries.map(([key, item]) => [unpack(key), unpack(item)]);

const tag = (type, value) => ({ [MARK]: type, v: value });

/* `inDocument`: toObject() hands a document's Map fields out as plain Maps, so what they came from is told along. */
function pack(value, inDocument = false) {
    const packItem = (item) => pack(item, inDocument);
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : tag('date', value.getTime());
    if (isObjectId(value)) return tag('id', value.toHexString());
    if (value instanceof Map) return tag(inDocument || typeof value.toJSON === 'function' ? 'docmap' : 'map', [...value].map((entry) => entry.map(packItem)));
    if (value instanceof Set) return tag('set', [...value].map(packItem));
    if (Array.isArray(value)) return value.map(packItem);
    if (!isPlain(value)) return value;
    if (typeof value.toObject === 'function') return pack(value.toObject(), true);
    if (typeof value.toJSON === 'function') return packItem(value.toJSON());
    const packed = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, packItem(item)]));
    return MARK in packed ? tag('object', packed) : packed;
}

const mapValues = (value) => Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unpack(item)]));

const READERS = {
    date: (value) => new Date(value),
    id: (value) => new mongoose.Types.ObjectId(value),
    map: (value) => new Map(readEntries(value)),
    docmap: (value) => new DocumentMap(readEntries(value)),
    set: (value) => new Set(value.map(unpack)),
    object: mapValues,
};

function unpack(value) {
    if (Array.isArray(value)) return value.map(unpack);
    if (!isPlain(value)) return value;
    const read = Object.prototype.hasOwnProperty.call(value, MARK) && READERS[value[MARK]];
    return read ? read(value.v) : mapValues(value);
}

const encode = (value) => JSON.stringify(pack(value));
const decode = (text) => unpack(JSON.parse(text));

module.exports = { encode, decode };
