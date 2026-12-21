/* AlianHub Agents, step 6 polish: plain words, contrast of the palette, and what the keyboard needs. */
const fs = require('fs');
const path = require('path');
const strings = require('../agents-app/locales/en.json');

const RENDERER = path.join(__dirname, '..', 'agents-app', 'renderer');
const css = fs.readFileSync(path.join(RENDERER, 'styles.css'), 'utf8');
const pages = ['index.html', 'small.html'].map((name) => ({ name, html: fs.readFileSync(path.join(RENDERER, name), 'utf8') }));

const allStrings = (node, at = '') => {
    if (typeof node === 'string') return [{ at, text: node }];
    if (Array.isArray(node)) return node.flatMap((item, i) => allStrings(item, `${at}[${i}]`));
    return Object.entries(node).flatMap(([key, value]) => allStrings(value, at ? `${at}.${key}` : key));
};

describe('no technical words on any screen', () => {
    it('has none of token, CLI, MCP, run, API or JSON in the app\'s words', () => {
        const banned = /\b(token|cli|mcp|run|api|json)\b/i;
        const found = allStrings(strings).filter(({ text }) => banned.test(text)).map(({ at, text }) => `${at}: ${text}`);
        expect(found).toEqual([]);
    });
});

const palette = (() => {
    const root = /:root\s*\{([^}]*)\}/.exec(css)[1];
    const vars = {};
    root.replace(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi, (m, name, hex) => { vars[name] = hex; });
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
    ['ink', 'light'], ['ink', 'surface'], ['ink-quiet', 'light'], ['ink-quiet', 'surface'], ['ink', 'highlight'],
    ['surface', 'night'], ['surface', 'ring-1'], ['surface', 'ring-2'], ['surface', 'ring-3'], ['surface', 'brand'],
    ['night-quiet', 'night'], ['night-quiet', 'ring-1'], ['night-quiet', 'ring-2'], ['night-quiet', 'ring-3'],
    ['highlight', 'night'], ['highlight', 'ring-2'], ['danger', 'surface'], ['danger', 'light'], ['safe', 'surface'],
    ['brand', 'surface'], ['brand', 'light'], ['brand-hover', 'surface'], ['planner', 'night'],
];

describe('contrast of the palette', () => {
    it('has every colour the styles use in the palette', () => {
        const used = [...new Set([...css.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]))].filter((name) => !['font', 'face-size'].includes(name));
        expect(used.filter((name) => !palette[name])).toEqual([]);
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

    it('shows the focus ring at 3:1 or more on light and on night', () => {
        expect(contrast('focus', 'light')).toBeGreaterThanOrEqual(3);
        expect(contrast('focus', 'surface')).toBeGreaterThanOrEqual(3);
        expect(contrast('focus-night', 'night')).toBeGreaterThanOrEqual(3);
        expect(css).toMatch(/:focus-visible\s*\{\s*outline:\s*3px solid var\(--focus\)/);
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
        ['.btn', '.switch', '.chip', '.link', '.needs-bar', '.chart__bar', '.check', '.back', '.team-card', '.rail__item, .rail__new'].forEach((selector) => {
            const body = rule(selector);
            const tall = Math.max(size(body, 'min-height'), size(body, 'height'));
            expect({ selector, tall: tall >= 44 }).toEqual({ selector, tall: true });
        });
        expect(size(rule('.send'), 'width')).toBeGreaterThanOrEqual(44);
        expect(size(rule('.btn--small'), 'min-height')).toBeGreaterThanOrEqual(44);
    });

    it('lets nothing move when Windows or the person asks for less motion', () => {
        expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\}[^}]*animation: none !important/);
    });
});
