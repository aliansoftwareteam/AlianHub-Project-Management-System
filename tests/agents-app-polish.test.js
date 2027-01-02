/* AlianHub Agents polish: plain words, the clean look's palette and its contrast, and what the keyboard needs. */
const fs = require('fs');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const { openApp } = require('./support/agentsRenderer');

const RENDERER = path.join(__dirname, '..', 'agents-app', 'renderer');
const css = fs.readFileSync(path.join(RENDERER, 'styles.css'), 'utf8');
const pages = ['index.html', 'small.html'].map((name) => ({ name, html: fs.readFileSync(path.join(RENDERER, name), 'utf8') }));

const allStrings = (node, at = '') => {
    if (typeof node === 'string') return [{ at, text: node }];
    if (Array.isArray(node)) return node.flatMap((item, i) => allStrings(item, `${at}[${i}]`));
    return Object.entries(node).flatMap(([key, value]) => allStrings(value, at ? `${at}.${key}` : key));
};

describe('no technical words on any screen', () => {
    it('has none of token, CLI, MCP, run, API or JSON in the app\'s words, except for the API key a person signed in with', () => {
        const banned = /\b(token|cli|mcp|run|api|json)\b/i;
        const found = allStrings(strings).filter(({ text }) => banned.test(text)).map(({ at, text }) => `${at}: ${text}`);
        expect(found).toEqual(['settings.claudeReadyKey: Uses your API key.']);
    });
});

describe('one word for one thing', () => {
    it('says computer, never PC, and counts characters, never letters', () => {
        const found = allStrings(strings).filter(({ text }) => /\bPCs?\b|\bletters\b/.test(text)).map(({ at, text }) => `${at}: ${text}`);
        expect(found).toEqual([]);
    });

    it('names Claude Code where the program on this computer is meant', () => {
        const { connect: { claude }, jobs, talk, tryOut, wait } = strings;
        const program = [
            claude.checking, claude.notFound, claude.tooOld, claude.install, claude.update, claude.installAsk, claude.installing, claude.installFailed, claude.found, claude.foundNoVersion,
            jobs.notReady, jobs.notReadyOld, jobs.failedClaude, jobs.failedStart, talk.app.freeNotReady, tryOut.startFailed, tryOut.claude, wait.claudeBody,
        ];
        expect(program.filter((text) => !text.includes('Claude Code'))).toEqual([]);
    });
});

describe('What leaves this computer, in Settings', () => {
    it.each([
        ['AlianHub gets', ['each job’s answer', 'the questions for you']],
        ['AlianHub also gets', ['what you write to your team or to one agent, and what they answer', 'your agents’ names', 'this computer’s name and the app’s version']],
        ['Owners and admins', ['can see your jobs', 'what you asked for and the answer', 'None of them can open your conversation', 'Only you can']],
        ['Anthropic', ['the words of each job', 'the files and tasks they read', 'through Claude Code, under your own account']],
        ['downloads.alianhub.com', ['updates']],
        ['claude.ai', ['When you press Install', 'installer']],
        ['passwords', ['The app never gives', 'an agent can read one that’s written in a file or a task']],
    ])('says plainly what stands behind "%s"', async (about, said) => {
        const app = await openApp();
        app.goTo('settings');
        await app.settle();
        const lines = app.byId('leaves-list').querySelectorAll('li').map((line) => line.textContent).filter((line) => line.includes(about)).join(' ');
        expect(said.filter((words) => !lines.includes(words))).toEqual([]);
    });
});

const ROOT = /:root\s*\{([^}]*)\}/.exec(css);

const palette = (() => {
    const vars = {};
    ROOT[1].replace(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi, (m, name, hex) => { vars[name] = hex; });
    ROOT[1].replace(/--([\w-]+):\s*rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/gi, (m, name, r, g, b, alpha) => {
        const over = (c) => Math.round(Number(c) * Number(alpha) + 255 * (1 - Number(alpha))).toString(16).padStart(2, '0');
        vars[name] = `#${over(r)}${over(g)}${over(b)}`;
    });
    return vars;
})();

const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a, b) => {
    const [hi, lo] = [luminance(palette[a]), luminance(palette[b])].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

/* Text colours on the backgrounds they sit on without saying so in the same rule. */
const INHERITED = [
    ...['page', 'surface', 'surface-muted', 'accent-soft', 'ok-soft', 'wait-soft', 'bad-soft'].map((on) => ['ink', on]),
    ...['page', 'surface', 'surface-muted'].flatMap((on) => [['ink-2', on], ['ink-3', on]]),
    ['accent', 'surface'], ['accent', 'page'], ['accent', 'accent-soft'],
    ['on-primary', 'primary'], ['on-primary', 'primary-hover'],
    ['ok', 'ok-soft'], ['ok', 'surface'], ['wait', 'wait-soft'], ['wait', 'surface'], ['bad', 'bad-soft'], ['bad', 'surface'],
];

/* A face's own settings: its outline, eye place and timing, and the palette colours its shape and colour classes pick. */
const FACE_SETTINGS = ['bot-clip', 'bot-eye-y', 'bot-eye-gap', 'bot-delay', 'bot-wake', 'bot-hi', 'bot-base', 'bot-deep', 'bot-gap'];
const FACE_COLOURS = ['bot-hi', 'bot-base', 'bot-deep', 'bot-gap', 'bot-eye'];

describe('contrast of the palette', () => {
    it('has every colour the styles use in the palette', () => {
        const used = [...new Set([...css.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]))].filter((name) => name !== 'font' && !FACE_SETTINGS.includes(name));
        expect(used.filter((name) => !palette[name])).toEqual([]);
        const rest = css.replace(ROOT[0], '');
        FACE_COLOURS.forEach((name) => [...rest.matchAll(new RegExp(`--${name}:\\s*([^;}]+)`, 'g'))].forEach(([, value]) => {
            expect(value.trim()).toMatch(/^var\(--[\w-]+\)$/);
            expect(palette[/--([\w-]+)/.exec(value)[1]]).toBeDefined();
        }));
    });

    it('keeps every colour in the one palette, light, with no gradient but the faces\' shine and no soft shadow', () => {
        const rest = css.replace(ROOT[0], '');
        expect(rest.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(|(?<![\w-])(?:white|black)(?![\w-])/gi)).toBeNull();
        const faceBody = /\n\.bot__body \{([^}]*)\}/.exec(css);
        expect(css.replace(faceBody[0], '')).not.toMatch(/gradient\(/);
        expect(faceBody[1].replace(/var\(--[\w-]+\)|transparent/g, '')).not.toMatch(/#|rgb|hsl|white|black/);
        [...css.matchAll(/box-shadow:\s*([^;}]+)/g)].forEach(([, value]) => expect(value).toMatch(/^(inset\s+)?-?\d+(px)?\s+-?\d+(px)?\s+0\s/));
        ['page', 'surface', 'surface-muted', 'accent-soft'].forEach((name) => expect(luminance(palette[name])).toBeGreaterThan(0.8));
        expect(css).not.toMatch(/background(-color)?:\s*var\(--accent\)/);
    });

    it('reaches 4.5:1 for every text and background pair set together in a rule', () => {
        const pairs = [];
        css.replace(/([^{}]+)\{([^}]*)\}/g, (m, selector, body) => {
            const colour = /(?:^|[;\s])color:\s*var\(--([\w-]+)\)/.exec(body);
            const background = /background(?:-color)?:\s*var\(--([\w-]+)\)\s*[;}]?/.exec(body);
            if (colour && background && palette[colour[1]] && palette[background[1]]) pairs.push({ selector: selector.trim(), text: colour[1], on: background[1] });
            return m;
        });
        expect(pairs.length).toBeGreaterThan(20);
        const low = pairs.map((p) => ({ ...p, ratio: Number(contrast(p.text, p.on).toFixed(2)) })).filter((p) => p.ratio < 4.5);
        expect(low).toEqual([]);
    });

    it('reaches 4.5:1 for text on the backgrounds it inherits', () => {
        const low = INHERITED.map(([text, on]) => ({ text, on, ratio: Number(contrast(text, on).toFixed(2)) })).filter((p) => p.ratio < 4.5);
        expect(low).toEqual([]);
    });

    it('shows the focus ring, field edges and switches at 3:1 or more', () => {
        ['page', 'surface', 'surface-muted', 'accent-soft'].forEach((on) => expect(contrast('focus', on)).toBeGreaterThanOrEqual(3));
        expect(contrast('field-edge', 'surface')).toBeGreaterThanOrEqual(3);
        expect(css).toMatch(/:focus-visible\s*\{\s*outline:\s*2px solid var\(--focus\);\s*outline-offset:\s*2px/);
    });
});

describe('keyboard', () => {
    it('gives every button a type and never takes an element out of the normal tab order', () => {
        pages.forEach(({ name, html }) => {
            const untyped = [...html.matchAll(/<button\b(?![^>]*\btype=)[^>]*>/g)].map((m) => `${name}: ${m[0]}`);
            expect(untyped).toEqual([]);
            expect(html).not.toMatch(/tabindex="[1-9]/);
        });
    });

    it('names every field', () => {
        pages.forEach(({ name, html }) => {
            const labelled = new Set([...html.matchAll(/<label[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]));
            const fields = [...html.matchAll(/<(input|select|textarea)\b[^>]*>/g)].map((m) => m[0]);
            const unnamed = fields.filter((field) => {
                const id = (/\bid="([^"]+)"/.exec(field) || [])[1];
                const inLabel = new RegExp(`<label[^>]*>\\s*${field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(html);
                return !(labelled.has(id) || /aria-label(ledby)?=|data-i18n-label=/.test(field) || inLabel);
            });
            expect(unnamed.map((f) => `${name}: ${f}`)).toEqual([]);
        });
    });

    it('makes every pressable thing at least 44 px', () => {
        const rule = (selector) => {
            const m = new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css);
            if (!m) throw new Error(`no rule for ${selector}`);
            return m[2];
        };
        const size = (body, prop) => Number(((new RegExp(`(^|[;\\s])${prop}:\\s*(\\d+)px`).exec(body)) || [])[2] || 0);
        ['.btn', '.switch', '.chip', '.link', '.needs-bar', '.chart__bar', '.check', '.back', '.team-card', '.rail__item, .rail__new', '.agent-tab', '.needs__item', '.app-row'].forEach((selector) => {
            const body = rule(selector);
            const tall = Math.max(size(body, 'min-height'), size(body, 'height'));
            expect({ selector, tall: tall >= 44 }).toEqual({ selector, tall: true });
        });
        expect(Math.max(size(rule('.send'), 'width'), size(rule('.send'), 'min-width'))).toBeGreaterThanOrEqual(44);
        expect(size(rule('.btn--small'), 'min-height')).toBeGreaterThanOrEqual(44);
        const reach = /inset:\s*-(\d+)px/.exec(rule('.member__open::after'));
        expect(size(rule('.member__open'), 'min-height') + 2 * Number(reach && reach[1])).toBeGreaterThanOrEqual(44);
        const choiceReach = /inset:\s*-(\d+)px/.exec(rule('.who__choice::after'));
        expect(size(rule('.who__choice'), 'min-height') + 2 * Number(choiceReach && choiceReach[1])).toBeGreaterThanOrEqual(44);
    });

    it('lets nothing move when Windows or the person asks for less motion', () => {
        expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\}[^}]*animation: none !important/);
    });
});
