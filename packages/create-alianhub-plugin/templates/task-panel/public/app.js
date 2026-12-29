import { createApp, languageTag } from './alianhub.js';

const form = document.getElementById('mine');
const text = document.getElementById('text');
const save = document.getElementById('save');
const message = document.getElementById('message');
const none = document.getElementById('none');
const others = document.getElementById('others');

const drafts = new Map();
let app = null;
let saved = '';

/* One key for each person and task, so two people who write at the same time never replace each other's note. */
const prefixOf = (taskId) => `notes.${taskId}.`;
const myKey = (taskId) => prefixOf(taskId) + app.context.userId;

const isShown = (taskId) => app.context.taskId === taskId;

function noteItem({ person, note }) {
    const item = document.createElement('li');
    const head = document.createElement('p');
    const name = document.createElement('strong');
    const time = document.createElement('time');
    const body = document.createElement('p');
    name.textContent = person;
    time.dateTime = note.updatedAt;
    time.className = 'quiet';
    time.textContent = new Intl.DateTimeFormat(languageTag(app.context.locale), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(note.updatedAt));
    body.className = 'text';
    body.textContent = note.value;
    head.append(name, ' ', time);
    item.append(head, body);
    return item;
}

async function showOthers(taskId) {
    const keys = (await app.listData({ prefix: prefixOf(taskId) })).map(({ key }) => key).filter((key) => key !== myKey(taskId));
    const userIds = keys.map((key) => key.split('.').pop());
    const [notes, people] = await Promise.all([
        Promise.all(keys.map((key) => app.getData({ key }))),
        keys.length ? app.getUsers({ filter: { userId: userIds.slice(0, 100) }, limit: 100 }) : [],
    ]);
    if (!isShown(taskId)) return;
    const nameOf = (userId) => people.find((person) => person.userId === userId)?.name || 'Someone who left';
    const items = notes.map((note, i) => note && noteItem({ note, person: nameOf(userIds[i]) })).filter(Boolean);
    others.replaceChildren(...items);
    none.hidden = items.length > 0;
}

async function showTask(taskId) {
    text.disabled = true;
    save.disabled = true;
    message.textContent = 'Loading…';
    const mine = await app.getData({ key: myKey(taskId) });
    if (!isShown(taskId)) return;
    saved = mine?.value || '';
    text.value = drafts.get(taskId) ?? saved;
    text.disabled = false;
    save.disabled = false;
    message.textContent = '';
    await showOthers(taskId);
}

async function saveNote(taskId) {
    const value = text.value.trim();
    save.disabled = true;
    message.textContent = 'Saving…';
    try {
        const key = myKey(taskId);
        if (value) await app.setData({ key, value });
        else await app.deleteData({ key });
        drafts.delete(taskId);
        if (!isShown(taskId)) return;
        saved = value;
        message.textContent = value ? 'Saved.' : 'Your note is deleted.';
    } finally {
        if (isShown(taskId)) save.disabled = false;
    }
}

/* Runs a step and says so when it fails, unless the person is on another task by then. */
async function attempt(what, step) {
    const { taskId } = app.context;
    try {
        await step(taskId);
    } catch (error) {
        if (isShown(taskId)) message.textContent = `${what} ${error.message}`;
        app.reportError(error, { source: step.name });
    }
}

const loadFailed = 'The notes could not be loaded.';

function showTheme({ theme }) {
    document.documentElement.dataset.theme = theme;
}

try {
    app = await createApp({ autoResize: true, reportErrors: true });
    showTheme(app.context);
    app.onContextChange((context, previous) => {
        showTheme(context);
        if (context.taskId === previous.taskId && context.locale === previous.locale) return;
        if (text.value !== saved) drafts.set(previous.taskId, text.value);
        attempt(loadFailed, showTask);
    });
    app.onDataChange(({ key }) => {
        if (key.startsWith(prefixOf(app.context.taskId)) && key !== myKey(app.context.taskId)) attempt(loadFailed, showOthers);
    });
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        attempt('Your note was not saved.', saveNote);
    });
    await attempt(loadFailed, showTask);
} catch (error) {
    message.textContent = error.code === 'not_embedded' ? 'This page works inside AlianHub. Open a task there.' : error.message;
}
