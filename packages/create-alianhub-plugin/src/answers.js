import { once } from 'node:events';
import { basename, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { InputError } from './errors.js';
import { TEMPLATES } from './templates.js';

const OFFICIAL_PREFIX = 'alianhub-';
const MAX_NAME = 60;
const TEMPLATE_NAMES = Object.keys(TEMPLATES);

/** The name of the folder is the id of the app, which the marketplace never lets it change. */
function folderOf(value) {
    const folder = resolve(value);
    const id = basename(folder);
    if (!/^[a-z0-9-]{3,60}$/.test(id)) {
        throw new InputError(`"${id}" cannot be the id of an app. Name the folder with 3 to 60 lowercase letters, digits and hyphens, for example my-app.`);
    }
    if (id.startsWith(OFFICIAL_PREFIX)) throw new InputError(`Names that start with ${OFFICIAL_PREFIX} are kept for official apps.`);
    return { folder, id };
}

function templateOf(value) {
    const name = TEMPLATE_NAMES[Number(value) - 1] || value;
    if (!Object.hasOwn(TEMPLATES, name)) throw new InputError(`There is no template "${value}". Choose ${TEMPLATE_NAMES.join(', ')}.`);
    return name;
}

function nameOf(value) {
    const name = value.trim();
    if (!name || name.length > MAX_NAME || /\p{Cc}/u.test(name)) throw new InputError(`The name people see must have 1 to ${MAX_NAME} characters, on one line.`);
    return name;
}

function urlOf(value) {
    const url = URL.canParse(value) ? new URL(value) : null;
    if (url?.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
        throw new InputError('--url takes an https address without a query, for example https://my-app.example.com/.');
    }
    return url.href.endsWith('/') ? url.href : `${url.href}/`;
}

const nameFrom = (id) => {
    const words = id.split('-').filter(Boolean).join(' ') || id;
    return words[0].toUpperCase() + words.slice(1);
};

const templateList = TEMPLATE_NAMES.map((name, i) => `${i + 1}. ${name.padEnd(11)} ${TEMPLATES[name].about}`).join('\n');

/** Asks until the answer is one that `read` takes. */
async function ask(terminal, question, preset, read) {
    for (;;) {
        const answer = (await terminal.question(`${question}${preset ? ` (${preset})` : ''}: `)).trim() || preset;
        try {
            return read(answer);
        } catch (error) {
            if (!(error instanceof InputError)) throw error;
            terminal.write(`${error.message}\n`);
        }
    }
}

/** What the new app is: from the flags, and from questions for the rest when a person can answer them. */
export async function readAnswers({ folder, values, input, output }) {
    const given = {
        place: folder === undefined ? null : folderOf(folder),
        template: values.template === undefined ? null : templateOf(values.template),
        name: values.name === undefined ? null : nameOf(values.name),
    };
    const url = values.url === undefined ? null : urlOf(values.url);

    if (!input.isTTY) {
        if (!given.place) throw new InputError('Name the folder of the new app, for example: create-alianhub-plugin my-app');
        return { ...given.place, template: given.template || TEMPLATE_NAMES[0], name: given.name || nameFrom(given.place.id), url };
    }

    const lines = createInterface({ input, output });
    const left = once(lines, 'close').then(() => { throw new InputError('\nStopped. Nothing was made.'); });
    left.catch(() => {});
    const terminal = { question: (text) => Promise.race([lines.question(text), left]), write: (text) => output.write(text) };
    try {
        const place = given.place || await ask(terminal, 'Folder of the new app', 'my-app', folderOf);
        const template = given.template || await ask(terminal, `${templateList}\nTemplate`, TEMPLATE_NAMES[0], templateOf);
        const name = given.name || await ask(terminal, 'Name people see', nameFrom(place.id), nameOf);
        return { ...place, template, name, url };
    } finally {
        lines.close();
    }
}

export { templateList };
