/* Runs the real AlianHub Agents window scripts in a vm with a small DOM, so a test can click through a screen with a fake window.agents. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RENDERER = path.join(__dirname, '..', '..', 'agents-app', 'renderer');
const SCRIPTS = ['icons.js', 'chatText.js', 'teamView.js', 'faces.js', 'waitView.js', 'pages.js', 'setup.js', 'readyTeams.js', 'masterRules.js', 'connectors.js', 'skills.js', 'app.js'];
const SMALL_SCRIPTS = ['icons.js', 'chatText.js', 'teamView.js', 'faces.js', 'small.js'];
const TAKES_FOCUS = ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'];

const camel = (name) => name.replace(/-([a-z])/g, (m, c) => c.toUpperCase());

class FakeElement {
    constructor(doc, tag) {
        this.ownerDocument = doc;
        this.tagName = String(tag).toUpperCase();
        this.attrs = new Map();
        this.dataset = {};
        this.children = [];
        this.parentNode = null;
        this.listeners = {};
        this.off = { hidden: false, disabled: false };
        this.value = '';
        this.checked = false;
        this.text = '';
        this.style = { setProperty() {}, removeProperty() {} };
        const classes = new Set();
        this.classList = {
            add: (...names) => names.forEach((n) => classes.add(n)),
            remove: (...names) => names.forEach((n) => classes.delete(n)),
            toggle: (name, on) => { const want = on === undefined ? !classes.has(name) : Boolean(on); if (want) classes.add(name); else classes.delete(name); return want; },
            contains: (name) => classes.has(name),
        };
    }

    get id() { return this.attrs.get('id') || ''; }

    set id(value) { this.setAttribute('id', value); }

    get className() { return this.attrs.get('class') || ''; }

    set className(value) { this.attrs.set('class', String(value)); }

    get hidden() { return this.off.hidden; }

    set hidden(value) { this.switchOff('hidden', value); }

    get disabled() { return this.off.disabled; }

    set disabled(value) { this.switchOff('disabled', value); }

    switchOff(how, value) {
        this.off[how] = Boolean(value);
        if (this.off[how]) this.dropFocus();
    }

    /* As in a browser, focus that was lost doesn't come back by itself when the control does. */
    dropFocus() { if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = null; }

    get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }

    set textContent(value) {
        this.children.forEach((c) => { if (c.dropFocus) c.dropFocus(); c.parentNode = null; });
        this.text = String(value);
        this.children = [];
    }

    get firstChild() { return this.children[0] || null; }

    get lastChild() { return this.children[this.children.length - 1] || null; }

    get childElementCount() { return this.children.length; }

    get isConnected() {
        let top = this;
        while (top.parentNode) top = top.parentNode;
        return top === this.ownerDocument.body || top.missing === true || this.ownerDocument.statics.includes(top);
    }

    setAttribute(name, value) {
        this.attrs.set(name, String(value));
        if (name.startsWith('data-')) this.dataset[camel(name.slice(5))] = String(value);
        if (name === 'hidden') this.hidden = true;
        if (name === 'id') this.ownerDocument.ids.set(String(value), this);
    }

    getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }

    hasAttribute(name) { return this.attrs.has(name); }

    removeAttribute(name) {
        this.attrs.delete(name);
        if (name.startsWith('data-')) delete this.dataset[camel(name.slice(5))];
        if (name === 'hidden') this.hidden = false;
    }

    toggleAttribute(name, on) { if (on === false || (on === undefined && this.attrs.has(name))) { this.removeAttribute(name); return false; } this.setAttribute(name, ''); return true; }

    appendChild(child) {
        if (!child) return child;
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        this.children.push(child);
        return child;
    }

    append(...nodes) { nodes.forEach((n) => this.appendChild(typeof n === 'string' ? this.ownerDocument.createTextNode(n) : n)); }

    prepend(...nodes) { nodes.reverse().forEach((n) => { if (n.parentNode) n.parentNode.removeChild(n); n.parentNode = this; this.children.unshift(n); }); }

    insertBefore(node, before) {
        if (!before) return this.appendChild(node);
        if (node.parentNode) node.parentNode.removeChild(node);
        node.parentNode = this;
        this.children.splice(Math.max(0, this.children.indexOf(before)), 0, node);
        return node;
    }

    removeChild(child) { if (child.dropFocus) child.dropFocus(); this.children = this.children.filter((c) => c !== child); child.parentNode = null; return child; }

    remove() { if (this.parentNode) this.parentNode.removeChild(this); }

    replaceChildren(...nodes) { this.textContent = ''; this.append(...nodes.filter(Boolean)); }

    replaceWith(node) { if (this.parentNode) { this.parentNode.insertBefore(node, this); this.remove(); } }

    contains(node) { return node === this || this.children.some((c) => c.contains && c.contains(node)); }

    addEventListener(type, handler) { (this.listeners[type] = this.listeners[type] || []).push(handler); }

    removeEventListener(type, handler) { this.listeners[type] = (this.listeners[type] || []).filter((h) => h !== handler); }

    dispatchEvent(event) {
        const e = { target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, key: '', ...event };
        let node = this;
        while (node) {
            e.currentTarget = node;
            (node.listeners[e.type] || []).slice().forEach((h) => h.call(node, e));
            node = node.parentNode;
        }
        return !e.defaultPrevented;
    }

    click() {
        if (this.disabled) return;
        if (TAKES_FOCUS.includes(this.tagName)) this.focus();
        this.dispatchEvent({ type: 'click' });
    }

    get canHoldFocus() { return this.isConnected && !this.disabled && !this.hidden; }

    focus() { if (this.canHoldFocus) this.ownerDocument.activeElement = this; }

    blur() {}

    select() {}

    scrollIntoView() {}

    scrollTo() {}

    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }; }

    closest(selector) { let node = this; while (node && node.matches) { if (node.matches(selector)) return node; node = node.parentNode; } return null; }

    matches(selector) { return this.ownerDocument.matcher(selector)(this); }

    descendants() { return this.children.flatMap((c) => (c.descendants ? [c, ...c.descendants()] : [])); }

    querySelectorAll(selector) { const test = this.ownerDocument.matcher(selector); return this.descendants().filter(test); }

    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

const ATTR_SELECTOR = /^\[([\w-]+)(?:="([^"]*)")?\]$/;

const createDocument = (html) => {
    const absent = new Map();
    let focused = null;
    const doc = {
        ids: new Map(),
        statics: [],
        listeners: {},
        get activeElement() { return focused && focused.canHoldFocus ? focused : doc.body; },
        set activeElement(node) { focused = node; },
    };
    doc.matcher = (selector) => {
        const parts = String(selector).split(',').map((s) => s.trim());
        const one = (part) => {
            const attr = ATTR_SELECTOR.exec(part);
            if (attr) return (node) => node.attrs && node.attrs.has(attr[1]) && (attr[2] === undefined || node.attrs.get(attr[1]) === attr[2]);
            if (part.startsWith('#')) return (node) => node.id === part.slice(1);
            if (part.startsWith('.')) return (node) => node.className.split(/\s+/).includes(part.slice(1));
            if (/^[a-z]+$/i.test(part)) return (node) => node.tagName === part.toUpperCase();
            return () => false;
        };
        const tests = parts.map(one);
        return (node) => tests.some((test) => test(node));
    };
    doc.createElement = (tag) => new FakeElement(doc, tag);
    doc.createElementNS = (ns, tag) => new FakeElement(doc, tag);
    doc.createTextNode = (text) => { const node = new FakeElement(doc, '#text'); node.text = String(text); return node; };
    doc.createDocumentFragment = () => new FakeElement(doc, '#fragment');
    doc.getElementById = (id) => {
        const last = doc.ids.get(id);
        if (last && last.isConnected) return last;
        const other = last && doc.all().find((node) => node.id === id);
        if (other) return other;
        if (!absent.has(id)) absent.set(id, Object.assign(new FakeElement(doc, 'div'), { missing: true }));
        return absent.get(id);
    };
    doc.all = () => [...doc.statics, ...doc.statics.flatMap((n) => n.descendants())];
    doc.querySelectorAll = (selector) => { const test = doc.matcher(selector); return [...new Set(doc.all())].filter(test); };
    doc.querySelector = (selector) => doc.querySelectorAll(selector)[0] || null;
    doc.addEventListener = (type, handler) => { (doc.listeners[type] = doc.listeners[type] || []).push(handler); };
    doc.removeEventListener = () => {};
    doc.documentElement = new FakeElement(doc, 'html');
    doc.body = new FakeElement(doc, 'body');
    doc.hidden = false;
    doc.visibilityState = 'visible';

    const TAG = /<([a-zA-Z][\w-]*)(\s[^>]*?)?\/?>/g;
    const ATTR = /([\w:-]+)(?:="([^"]*)")?/g;
    let match;
    while ((match = TAG.exec(html))) {
        const attrs = match[2] || '';
        if (!/\b(id|data-[\w-]+)=/.test(attrs)) continue;
        const node = new FakeElement(doc, match[1]);
        let a;
        ATTR.lastIndex = 0;
        while ((a = ATTR.exec(attrs))) node.setAttribute(a[1], a[2] === undefined ? '' : a[2]);
        doc.statics.push(node);
    }
    return doc;
};

const loadRenderer = ({ agents, strings = require('../../agents-app/locales/en.json') }) => {
    const document = createDocument(fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8'));
    const frames = [];
    const windowListeners = {};
    const intervals = [];
    const clock = { now: Date.now() };
    const context = {
        document,
        console,
        setTimeout,
        clearTimeout,
        setInterval: (fn) => { intervals.push(fn); return intervals.length; },
        clearInterval: () => {},
        requestAnimationFrame: (fn) => { frames.push(fn); return frames.length; },
        cancelAnimationFrame: () => {},
        performance: { now: () => Date.now() },
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
        getComputedStyle: () => ({ getPropertyValue: () => '' }),
        addEventListener: (type, handler) => { (windowListeners[type] = windowListeners[type] || []).push(handler); },
        removeEventListener: () => {},
        navigator: { language: 'en' },
        Intl,
        agents: new Proxy(agents, { get: (target, name) => (name === 'strings' ? async () => strings : target[name]) }),
    };
    context.window = context;
    context.self = context;
    context.testClock = clock;
    vm.createContext(context);
    vm.runInContext('Date.now = () => testClock.now;', context);
    SCRIPTS.forEach((file) => vm.runInContext(fs.readFileSync(path.join(RENDERER, file), 'utf8'), context, { filename: file }));
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const byId = (id) => document.getElementById(id);
    const submit = (id) => byId(id).dispatchEvent({ type: 'submit' });
    const goTo = (page) => document.querySelectorAll(`[data-go="${page}"]`)[0].click();
    const fire = (type) => [...(windowListeners[type] || []), ...(document.listeners[type] || [])].forEach((handler) => handler({ type, preventDefault() {} }));
    const tick = () => intervals.slice().forEach((fn) => fn());
    const paint = () => frames.splice(0).forEach((fn) => fn(clock.now));
    return { context, document, windowListeners, clock, byId, submit, goTo, settle, fire, tick, paint };
};

/* What has the keyboard, in words a failing test can print: its text, or its id, or nothing. */
const focusIn = (document) => () => document.activeElement.textContent || document.activeElement.id;

/* A window's bridge: `answers` holds the calls a test cares about, and every other call answers null. */
const bridge = (answers) => {
    const calls = [];
    const handlers = {};
    const api = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => {
                if (/^on[A-Z]/.test(name)) { handlers[name] = args[0]; return undefined; }
                calls.push([name, ...args]);
                return Promise.resolve(answers[name] ? answers[name](...args) : null);
            };
        },
    });
    return { api, handlers, called: (name) => calls.filter(([done]) => done === name).map(([, ...args]) => args) };
};

const signedIn = (more = {}) => ({
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme', claude: { phase: 'ready' },
    folder: { path: 'D:\\Agents', ok: true }, agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: [] }, jobs: { phase: 'idle' },
    questions: { phase: 'ok', list: [], count: 0 }, prefs: {}, ...more,
});

const openApp = async ({ state = signedIn(), answers = {} } = {}) => {
    const { api, handlers, called } = bridge({ state: () => state, ...answers });
    const ui = loadRenderer({ agents: api });
    await ui.settle();
    const press = async (node) => { node.click(); await ui.settle(); };
    const push = async (next) => { handlers.onState(next); await ui.settle(); };
    return { ...ui, handlers, called, press, push, focused: focusIn(ui.document) };
};

const loadSmall = async ({ kind, proposalId = '', failed = '', answers = {}, strings = require('../../agents-app/locales/en.json') }) => {
    const document = createDocument(fs.readFileSync(path.join(RENDERER, 'small.html'), 'utf8'));
    const { api, handlers, called } = bridge({ strings: () => strings, ...answers });
    const windowListeners = {};
    const context = {
        document,
        console,
        setTimeout,
        clearTimeout,
        URLSearchParams,
        Intl,
        navigator: { language: 'en' },
        location: { search: `?kind=${kind}&proposalId=${proposalId}&failed=${failed}` },
        addEventListener: (type, handler) => { (windowListeners[type] = windowListeners[type] || []).push(handler); },
        small: api,
    };
    context.window = context;
    vm.createContext(context);
    SMALL_SCRIPTS.forEach((file) => vm.runInContext(fs.readFileSync(path.join(RENDERER, file), 'utf8'), context, { filename: file }));
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    for (let i = 0; i < 5; i += 1) await settle();
    const byId = (id) => document.getElementById(id);
    const submit = (id) => byId(id).dispatchEvent({ type: 'submit' });
    const press = async (id) => { byId(id).click(); await settle(); };
    const fire = (type) => (windowListeners[type] || []).forEach((handler) => handler({ type }));
    return { document, byId, submit, settle, press, fire, handlers, called, focused: focusIn(document) };
};

module.exports = { loadRenderer, loadSmall, openApp, signedIn, createDocument, FakeElement };
