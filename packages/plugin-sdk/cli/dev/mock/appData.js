import { invalid, refusal } from './errors.js';

const KEY = /^[A-Za-z0-9._:-]{1,200}$/;
const PREFIX = /^[A-Za-z0-9._:-]{0,200}$/;
const LIST_LIMIT = 1000;

const isMissing = (value) => value === undefined || value === null;

function keyOf(key) {
    if (typeof key !== 'string' || !KEY.test(key)) throw invalid('key must be 1 to 200 letters, digits, dots, underscores, colons or hyphens.');
    return key;
}

/** The app data of one company and one person, kept until the dev server stops. */
export function createAppData({ maxKeys = 1000, maxValueBytes = 1024 * 1024, onCompanyChange = () => {} } = {}) {
    const areas = { company: new Map(), user: new Map() };

    function areaOf(scope) {
        const name = isMissing(scope) || scope === '' ? 'company' : scope;
        if (!Object.hasOwn(areas, name)) throw invalid('scope must be "company" or "user".');
        return { name, rows: areas[name] };
    }

    return {
        getData({ key, scope }) {
            const { name, rows } = areaOf(scope);
            const row = rows.get(keyOf(key));
            return row ? { key, scope: name, value: JSON.parse(row.json), updatedAt: row.updatedAt } : null;
        },

        setData({ key, value, scope }) {
            const { name, rows } = areaOf(scope);
            keyOf(key);
            if (value === undefined) throw invalid('value is required.');
            const json = JSON.stringify(value);
            const size = Buffer.byteLength(json, 'utf8');
            if (size > maxValueBytes) throw refusal('quota_exceeded', `A value may be at most ${maxValueBytes} bytes.`);
            if (!rows.has(key) && rows.size >= maxKeys) throw refusal('quota_exceeded', `This app may keep at most ${maxKeys} keys here.`);
            const updatedAt = new Date().toISOString();
            rows.set(key, { json, size, updatedAt });
            if (name === 'company') onCompanyChange(key);
            return { key, scope: name, size, updatedAt };
        },

        deleteData({ key, scope }) {
            const { name, rows } = areaOf(scope);
            const deleted = rows.delete(keyOf(key));
            if (deleted && name === 'company') onCompanyChange(key);
            return { key, scope: name, deleted };
        },

        listData({ scope, prefix }) {
            const { rows } = areaOf(scope);
            const start = isMissing(prefix) ? '' : prefix;
            if (typeof start !== 'string' || !PREFIX.test(start)) throw invalid('prefix must be at most 200 letters, digits, dots, underscores, colons or hyphens.');
            return [...rows]
                .filter(([key]) => key.startsWith(start))
                .sort(([a], [b]) => (a < b ? -1 : 1))
                .slice(0, LIST_LIMIT)
                .map(([key, { size, updatedAt }]) => ({ key, size, updatedAt }));
        },
    };
}
