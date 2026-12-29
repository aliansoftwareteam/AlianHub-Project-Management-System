import { createBridge, PAGE_MAX_HEIGHT } from '/bridge.js';

const LOCALES = [
    ['en', 'English'], ['hi', 'Hindi'], ['ar', 'Arabic'], ['spa', 'Spanish'], ['fr', 'French'], ['ge', 'German'], ['ptBr', 'Portuguese (Brazil)'],
    ['ja', 'Japanese'], ['it', 'Italian'], ['gr', 'Greek'], ['ch', 'Chinese'], ['ru', 'Russian'], ['ko', 'Korean'], ['gu', 'Gujarati'],
];
const PANEL_HEIGHT = { min: 320, max: 2400 };
const KEPT = 'alianhub-dev';
const MAX_ENTRIES = 200;

const byId = (id) => document.getElementById(id);
const json = (value) => JSON.stringify(value, null, 2);

function el(tag, properties = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(properties).forEach(([name, value]) => {
        if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
        else if (name in node && name !== 'sandbox') node[name] = value;
        else node.setAttribute(name, value);
    });
    node.append(...children.filter((child) => child !== null));
    return node;
}

const options = (rows, chosen) => rows.map(([value, label]) => el('option', { value, selected: value === chosen }, label));

function field(id, label, rows, chosen, onchange) {
    return el('div', { className: 'fields' }, el('label', { htmlFor: id }, label), el('select', { id, onchange }, ...options(rows, chosen)));
}

async function ask(path, body) {
    const response = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const { result, error } = await response.json();
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return result;
}

function readKept() {
    try {
        return JSON.parse(sessionStorage.getItem(KEPT)) || {};
    } catch {
        return {};
    }
}

const chosen = { theme: 'light', locale: 'en', projectId: '', taskId: '', ...readKept() };
let host = null;
let frames = [];

function choose(changes) {
    Object.assign(chosen, changes);
    sessionStorage.setItem(KEPT, JSON.stringify(chosen));
    document.documentElement.dataset.theme = chosen.theme;
}

const say = (text) => { byId('status').textContent = text; };

function noteFor({ type, payload, ignored }) {
    if (ignored) return `Ignored: ${ignored}`;
    if (type === 'alianhub:v1:navigate') return 'AlianHub would open this page. The mock stays here.';
    if (type === 'alianhub:v1:error') return payload.fatal === false ? 'The app stays on screen.' : 'The app is replaced by a "stopped working" message.';
    return payload?.error ? `${payload.error.code}: ${payload.error.message}` : '';
}

function log(entry) {
    const { from, type, payload, ignored } = entry;
    const about = [payload?.method, payload?.path, payload?.key, payload?.height].find((value) => value !== undefined);
    const note = noteFor(entry);
    byId('log').prepend(el('li', { 'data-type': type },
        el('details', {},
            el('summary', {},
                el('span', { className: 'from' }, from === 'app' ? 'App → AlianHub' : 'AlianHub → app'),
                ' ',
                el('code', {}, about === undefined ? type : `${type} ${about}`),
                note ? el('span', { className: ignored || payload?.error ? 'failed' : 'quiet' }, ` ${note}`) : null),
            el('pre', {}, json(payload)))));
    while (byId('log').children.length > MAX_ENTRIES) byId('log').lastChild.remove();
}

function openFrame({ place, title, extra = () => ({}), resize, onFatal, maxHeight = PAGE_MAX_HEIGHT }) {
    const { app, workspace, appVersion } = host;
    const frame = el('iframe', { src: place.url, title, className: 'frame', sandbox: 'allow-scripts allow-forms allow-same-origin allow-popups' });
    const bridge = createBridge({
        address: place.url,
        permissions: app.permissions,
        target: () => frame.contentWindow,
        context: () => ({
            companyId: workspace.companyId,
            projectId: chosen.projectId || null,
            userId: workspace.userId,
            locale: chosen.locale,
            theme: chosen.theme,
            pluginId: app.id,
            permissions: [...app.permissions],
            appVersion,
            ...extra(),
        }),
        callApi: (method, args) => ask('/api/bridge', { method, args }),
        navigate(path) {
            if (path.split(/[/?#]/)[1] !== workspace.companyId) return false;
            say(`AlianHub would open ${path}`);
            return true;
        },
        resize,
        onError: onFatal,
        reportError: ({ message, source }) => say(`Counted in the analytics of the app: ${message}${source ? ` (${source})` : ''}`),
        maxHeight,
        log,
    });
    frame.addEventListener('load', () => {
        resize(0);
        bridge.sendInit();
    });
    frames.push({ frame, bridge, place });
    return frame;
}

const liveNote = ({ kind, address }) => (kind === 'remote' ? el('p', { className: 'quiet' }, `This is the live address ${address}. Name it in map in alianhub.dev.json to see the files on this computer.`) : null);

function crashed(title, text) {
    return el('div', { className: 'card stack', role: 'alert' }, el('h2', {}, title), text ? el('p', {}, text) : null, el('button', { type: 'button', onclick: render }, 'Reload'));
}

function pageView() {
    const { app, workspace } = host;
    const area = el('div', { className: 'page' });
    area.append(openFrame({
        place: app.page,
        title: app.name,
        resize(height) {
            area.classList.toggle('sized', height > 0);
            area.style.height = height > 0 ? `${height}px` : '';
        },
        onFatal: () => area.replaceWith(crashed(`${app.name} stopped working`, 'Something went wrong inside this plugin. Reload it, or deactivate it if it keeps failing.')),
    }));
    const projects = [['', 'No project'], ...workspace.projects.map((project) => [project._id, project.ProjectName])];
    return [
        field('project', 'Project', projects, chosen.projectId, (event) => {
            choose({ projectId: event.target.value });
            frames.forEach(({ bridge }) => bridge.sendContextChanged());
        }),
        liveNote(app.page),
        area,
    ];
}

function taskView() {
    const { app, workspace } = host;
    const { tasks } = workspace;
    if (!tasks.some((task) => task._id === chosen.taskId)) choose({ taskId: tasks[0]._id });
    const task = () => tasks.find((one) => one._id === chosen.taskId);
    const name = el('h2', {}, task().TaskName);
    const frame = openFrame({
        place: app.taskPanel,
        title: `${app.name} for this task`,
        extra: () => ({ projectId: task().ProjectID, entryPoint: 'taskPanel', taskId: chosen.taskId }),
        resize(height) { frame.style.height = `${Math.max(PANEL_HEIGHT.min, height)}px`; },
        onFatal: () => frame.replaceWith(crashed(`${app.name} stopped working in this tab.`)),
        maxHeight: PANEL_HEIGHT.max,
    });
    return [
        field('task', 'Task', tasks.map((one) => [one._id, `${one.TaskKey} ${one.TaskName}`]), chosen.taskId, (event) => {
            choose({ taskId: event.target.value });
            name.textContent = task().TaskName;
            frames.forEach(({ bridge }) => bridge.sendContextChanged());
        }),
        liveNote(app.taskPanel),
        el('div', { className: 'card task' }, name, el('p', { className: 'quiet' }, `Tab: ${app.taskPanel.label}`), frame),
    ];
}

function counter({ value, unit, label, trend }) {
    const number = new Intl.NumberFormat('en');
    return [
        el('p', { className: 'value' }, `${number.format(value)}${unit ? ` ${unit}` : ''}`),
        label ? el('p', { className: 'quiet' }, label) : null,
        trend === null ? null : el('p', {}, `${trend >= 0 ? '▲' : '▼'} ${number.format(Math.abs(trend))}`),
    ];
}

function chart({ chartType, labels, series }) {
    const names = series.map((one, i) => one.name || `Series ${i + 1}`);
    return [el('table', {},
        el('caption', {}, `AlianHub draws these numbers as a chart: ${chartType}.`),
        el('thead', {}, el('tr', {}, el('td', {}), ...names.map((name) => el('th', { scope: 'col' }, name)))),
        el('tbody', {}, ...labels.map((label, i) => el('tr', {}, el('th', { scope: 'row' }, label), ...series.map((one) => el('td', {}, String(one.values[i])))))))];
}

async function loadWidget(area, key) {
    area.replaceChildren(el('p', { className: 'quiet' }, 'Loading…'));
    try {
        const data = await ask(`/api/widget?key=${encodeURIComponent(key)}`);
        area.replaceChildren(...(data.type === 'counter' ? counter(data) : chart(data)).filter(Boolean));
    } catch (error) {
        area.replaceChildren(el('p', { className: 'failed' }, error.message));
    }
}

function widgetView() {
    return [el('div', { className: 'grid' }, ...host.app.widgets.map((widget) => {
        const card = el('section', { className: 'card widget', 'aria-label': widget.label }, el('h2', {}, widget.label));
        card.style.gridColumn = `span ${widget.size.w}`;
        card.style.gridRow = `span ${widget.size.h}`;
        if (widget.type === 'iframe') {
            const frame = openFrame({
                place: widget,
                title: widget.label,
                extra: () => ({ projectId: null, widgetKey: widget.key }),
                resize: () => false,
                onFatal: () => frame.replaceWith(el('p', { className: 'failed' }, 'The card shows an error, because the app reported a fatal one.')),
            });
            card.append(...[liveNote(widget), frame].filter(Boolean));
            return card;
        }
        const area = el('div', {});
        card.append(area, el('button', { type: 'button', onclick: () => loadWidget(area, widget.key) }, 'Ask again'));
        loadWidget(area, widget.key);
        return card;
    }))];
}

function delivery({ url, headers, body, status, answer, error, durationMs }) {
    const isDelivered = status >= 200 && status < 300;
    const result = error ? `Not delivered: ${error}` : `${isDelivered ? 'Delivered' : 'Not delivered'}: your server answered ${status}`;
    return el('li', { className: 'card' },
        el('p', { className: isDelivered ? '' : 'failed' }, `${body.event}. ${result}, ${durationMs} ms.`),
        el('details', {}, el('summary', {}, 'What was sent and answered'),
            el('pre', {}, `POST ${url}\n${Object.entries(headers).map(([name, value]) => `${name}: ${value}`).join('\n')}\n\n${json(body)}`),
            answer === undefined ? null : el('pre', {}, answer || '(an empty answer)')));
}

function webhookView() {
    const { address, url, kind, events, secret } = host.app.webhooks;
    const sent = el('ol', { className: 'stack' });
    const send = async () => {
        const event = byId('event').value;
        say(`Sending ${event}…`);
        try {
            const outcome = await ask('/api/webhook', { event });
            sent.prepend(delivery(outcome));
            say(outcome.error ? `${event} was not delivered.` : `Your server answered ${outcome.status}.`);
        } catch (error) {
            say(error.message);
        }
    };
    return [
        el('div', { className: 'card' }, el('dl', {},
            el('dt', {}, 'Address'), el('dd', {}, el('code', {}, address)),
            el('dt', {}, 'Here'), el('dd', {}, kind === 'local' ? el('code', {}, url) : 'Not on this computer yet. Name it in map in alianhub.dev.json.'),
            el('dt', {}, 'Signing secret'), el('dd', {}, el('code', {}, secret)))),
        el('div', { className: 'fields' }, field('event', 'Event', events.map((event) => [event, event]), events[0]), el('button', { type: 'button', className: 'main', onclick: send }, 'Send')),
        sent,
    ];
}

const VIEWS = {
    page: { label: () => 'App page', isShown: (app) => app.page, draw: pageView },
    task: { label: () => 'Task panel', isShown: (app) => app.taskPanel, draw: taskView },
    widgets: { label: () => 'Widgets', isShown: (app) => app.widgets.length, draw: widgetView },
    webhooks: { label: () => 'Webhooks', isShown: (app) => app.webhooks, draw: webhookView },
};

function render() {
    frames = [];
    say('');
    const { app, problems } = host;
    byId('problems').replaceChildren(...(problems.length ? [
        el('strong', {}, app ? 'The app below is the last version without problems.' : 'The app shows here once this is fixed.'),
        el('ul', {}, ...problems.map((problem) => el('li', {}, problem))),
    ] : []));
    if (!app) {
        byId('stage').replaceChildren();
        return;
    }
    document.title = `${app.name} in a mock AlianHub`;
    byId('app-name').textContent = `${app.name} ${app.version}`;

    const places = Object.keys(VIEWS).filter((name) => VIEWS[name].isShown(app));
    const current = places.includes(location.hash.slice(1)) ? location.hash.slice(1) : places[0];
    byId('places').replaceChildren(...places.map((name) => {
        const link = el('a', { href: `#${name}` }, VIEWS[name].label());
        if (name === current) link.setAttribute('aria-current', 'page');
        return link;
    }));
    byId('stage').replaceChildren(...(current ? VIEWS[current].draw().filter(Boolean) : [el('p', {}, 'manifest.json names no page, task panel, widget or webhook, so there is nothing to show.')]));
}

async function load() {
    host = await ask('/api/app');
    render();
}

function listen() {
    let isLost = false;
    const events = new EventSource('/api/events');
    events.addEventListener('open', () => {
        if (isLost) location.reload();
    });
    events.addEventListener('error', () => {
        isLost = true;
        say('The dev server stopped. This page comes back when it runs again.');
    });
    events.addEventListener('message', ({ data }) => {
        const { type, key } = JSON.parse(data);
        if (type === 'data-changed') frames.forEach(({ bridge }) => bridge.sendDataChanged(key));
        else if (type === 'reload-app') load();
        else if (frames.length) render();
    });
}

window.addEventListener('message', (event) => frames.forEach(({ bridge }) => bridge.handleMessage(event)));
window.addEventListener('hashchange', render);
byId('clear').addEventListener('click', () => byId('log').replaceChildren());
byId('locale').append(...options(LOCALES, chosen.locale));
byId('theme').value = chosen.theme;
byId('theme').addEventListener('change', (event) => {
    choose({ theme: event.target.value });
    frames.forEach(({ bridge }) => bridge.sendContextChanged());
});
byId('locale').addEventListener('change', (event) => {
    choose({ locale: event.target.value });
    // A dashboard is drawn again in the new language, so a widget gets it with a new start, not as a change.
    if (frames.some(({ place }) => place.key)) render();
    else frames.forEach(({ bridge }) => bridge.sendContextChanged());
});

choose({});
listen();
await load();
