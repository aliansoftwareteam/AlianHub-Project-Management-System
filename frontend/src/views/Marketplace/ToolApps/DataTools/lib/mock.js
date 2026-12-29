export const MAX_MOCK_ROWS = 10000;
export const MAX_MOCK_FIELDS = 30;

const FIRST = ['Ava', 'Ben', 'Chloe', 'Dev', 'Elena', 'Farid', 'Grace', 'Hiro', 'Isla', 'Jonah', 'Kira', 'Leo', 'Maya', 'Nikhil', 'Olivia', 'Pablo', 'Quinn', 'Rosa', 'Sami', 'Tara', 'Umar', 'Vera', 'Wes', 'Yara', 'Zane'];
const LAST = ['Adler', 'Bose', 'Castillo', 'Dunn', 'Ekwueme', 'Fischer', 'Garcia', 'Haddad', 'Ito', 'Jensen', 'Kowalski', 'Lindqvist', 'Mehta', 'Nakamura', 'Okafor', 'Petrov', 'Quiroga', 'Rossi', 'Santos', 'Tanaka', 'Usman', 'Varga', 'Walsh', 'Young', 'Zhou'];
const COMPANY_A = ['North', 'Blue', 'Bright', 'Silver', 'Oak', 'Swift', 'Clear', 'Iron', 'Green', 'Summit'];
const COMPANY_B = ['Labs', 'Works', 'Systems', 'Foods', 'Logistics', 'Studio', 'Partners', 'Energy', 'Health', 'Media'];
const CITIES = ['Lisbon', 'Toronto', 'Nairobi', 'Osaka', 'Melbourne', 'Bogotá', 'Oslo', 'Pune', 'Austin', 'Kraków', 'Cape Town', 'Seoul'];
const COUNTRIES = ['Portugal', 'Canada', 'Kenya', 'Japan', 'Australia', 'Colombia', 'Norway', 'India', 'United States', 'Poland', 'South Africa', 'South Korea'];
const WORDS = ['apple', 'river', 'stone', 'cloud', 'lamp', 'forest', 'signal', 'garden', 'harbor', 'pixel', 'meadow', 'rocket', 'cedar', 'violet', 'anchor', 'canvas'];
const DOMAINS = ['example.com', 'example.org', 'example.net'];

export const FIELD_TYPES = ['id', 'first_name', 'last_name', 'full_name', 'email', 'phone', 'company', 'city', 'country', 'date', 'integer', 'decimal', 'yes_no', 'unique_id', 'word'];

export function seededRandom(seed) {
    let state = (Number(seed) >>> 0) || 1;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const pad2 = (n) => String(n).padStart(2, '0');

function makeValue(field, index, rand) {
    const pick = (list) => list[Math.floor(rand() * list.length)];
    const between = (min, max) => min + rand() * (max - min);
    const min = Number.isFinite(Number(field.min)) && field.min !== '' ? Number(field.min) : 0;
    const max = Number.isFinite(Number(field.max)) && field.max !== '' ? Number(field.max) : 1000;
    const low = Math.min(min, max);
    const high = Math.max(min, max);
    switch (field.type) {
        case 'id': return index + 1;
        case 'first_name': return pick(FIRST);
        case 'last_name': return pick(LAST);
        case 'full_name': return `${pick(FIRST)} ${pick(LAST)}`;
        case 'email': return `${pick(FIRST).toLowerCase()}.${pick(LAST).toLowerCase()}${Math.floor(rand() * 100)}@${pick(DOMAINS)}`;
        case 'phone': return `+1 555 ${String(Math.floor(between(100, 999)))} ${String(Math.floor(between(1000, 9999)))}`;
        case 'company': return `${pick(COMPANY_A)} ${pick(COMPANY_B)}`;
        case 'city': return pick(CITIES);
        case 'country': return pick(COUNTRIES);
        case 'date': {
            const start = Date.UTC(2020, 0, 1);
            const day = new Date(start + Math.floor(rand() * 2557) * 86400000);
            return `${day.getUTCFullYear()}-${pad2(day.getUTCMonth() + 1)}-${pad2(day.getUTCDate())}`;
        }
        case 'integer': return Math.floor(between(Math.ceil(low), Math.floor(high) + 1));
        case 'decimal': return Math.round(between(low, high) * 100) / 100;
        case 'yes_no': return rand() < 0.5;
        case 'unique_id': {
            const hex = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16)).join('');
            return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${'89ab'[Math.floor(rand() * 4)]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
        }
        case 'word': return pick(WORDS);
        default: return '';
    }
}

export function mockRows(fields, count, seed = Date.now()) {
    const rand = seededRandom(seed);
    const used = fields.slice(0, MAX_MOCK_FIELDS).filter((field) => FIELD_TYPES.includes(field.type));
    const total = Math.max(0, Math.min(MAX_MOCK_ROWS, Math.floor(Number(count)) || 0));
    const names = used.map((field, index) => String(field.name || '').trim() || `${field.type}_${index + 1}`);
    const records = Array.from({ length: total }, (_, index) => used.map((field) => makeValue(field, index, rand)));
    return { names, records };
}
