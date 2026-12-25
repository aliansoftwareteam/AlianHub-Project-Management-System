// A words skill: a name, what it's for and how to do it, for agents that work on a person's PC. Claude Code does the
// work there, so it needs no template, answer shape or actions, and AlianHub's own runs never start one.

const { findSecrets } = require('./secretScan');
const { SKILL_VERSION } = require('./catalogues');
const { CODE } = require('./externalReads');

const FORM = Object.freeze({ WORDS: 'words', FULL: 'full' });
const LIMITS = Object.freeze({ name: 80, description: 1000, instructions: 4000 });
const PARTS = Object.freeze(Object.keys(LIMITS));
const MAX_BASE_KEY = 72;

const isWords = (doc) => Boolean(doc) && doc.form === FORM.WORDS;

const error = (field, code, message, extra) => ({ field, code, message, ...(extra || {}) });

const textOf = (part, value) => {
    const text = String(value).trim();
    return part === 'name' ? text.replace(/\s+/g, ' ') : text;
};

const validateWords = (input = {}) => {
    const given = input && typeof input === 'object' ? input : {};
    const errors = [];
    const value = {};
    PARTS.forEach((part) => {
        const raw = given[part];
        if (raw !== undefined && raw !== null && typeof raw !== 'string') { errors.push(error(part, 'invalid', 'must be text')); return; }
        const text = textOf(part, raw || '');
        if (!text) errors.push(error(part, 'required', 'required'));
        else if (text.length > LIMITS[part]) errors.push(error(part, 'too_long', `must be ${LIMITS[part]} characters or fewer`, { max: LIMITS[part] }));
        value[part] = text;
    });
    findSecrets(value).forEach(({ field, kind }) => errors.push(error(field, CODE.SECRET_IN_BODY, `looks like ${kind}; never put a password, a key or a token in a skill`)));
    return errors.length ? { ok: false, errors, value: null } : { ok: true, errors: [], value };
};

/* Lowercase letters and digits joined by dashes, always a valid skill key, even for a name in another script. */
const baseKeyOf = (name) => {
    const slug = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+/, '')
        .slice(0, MAX_BASE_KEY)
        .replace(/-+$/, '');
    if (slug.length >= 2) return slug;
    return slug ? `skill-${slug}` : 'skill';
};

const freeKeyOf = (base, taken) => {
    if (!taken.has(base)) return base;
    for (let n = 2; n < 1000; n += 1) {
        const key = `${base}-${n}`;
        if (!taken.has(key)) return key;
    }
    return `${base}-${Date.now().toString(36)}`;
};

const documentOf = (key, { name, description, instructions }) => ({
    key, name, description,
    form: FORM.WORDS,
    version: SKILL_VERSION,
    enabled: true,
    inputs: [], gather: [], emit: [], emits: [],
    prompt: { instructions },
    risk: 'low',
});

/* The parts of a stored words skill with a change laid over them, checked, as the fields to set. */
const changeOf = (existing, patch = {}) => {
    const merged = {
        name: patch.name !== undefined ? patch.name : existing.name,
        description: patch.description !== undefined ? patch.description : existing.description,
        instructions: patch.instructions !== undefined ? patch.instructions : (existing.prompt && existing.prompt.instructions),
    };
    const checked = validateWords(merged);
    const errors = [...checked.errors];
    if (patch.enabled !== undefined && typeof patch.enabled !== 'boolean') errors.push(error('enabled', 'invalid', 'must be true or false'));
    if (errors.length) return { ok: false, errors, set: null };
    const { name, description, instructions } = checked.value;
    return { ok: true, errors: [], set: { name, description, prompt: { instructions }, ...(typeof patch.enabled === 'boolean' ? { enabled: patch.enabled } : {}) } };
};

module.exports = { FORM, LIMITS, PARTS, isWords, validateWords, baseKeyOf, freeKeyOf, documentOf, changeOf };
