/* AlianHub Agents: each agent's moving face, from its name and its mood, and the places where it keeps still. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const strings = require('../agents-app/locales/en.json');
const Faces = require('../agents-app/renderer/faces');
const TeamView = require('../agents-app/renderer/teamView');
const { createDocument, loadRenderer, openApp, signedIn } = require('./support/agentsRenderer');

const RENDERER = path.join(__dirname, '..', 'agents-app', 'renderer');
const USUAL_HELPERS = ['Researcher', 'Planner', 'Writer', 'Checker', 'Reviewer', 'Scout', 'Editor'];
const T0 = 1800000000000;

const classesOf = (node) => node.className.split(/\s+/).filter(Boolean);

const recordingDocument = () => {
    const doc = createDocument('');
    const make = doc.createElement;
    doc.createElement = (tag) => {
        const node = make(tag);
        const props = new Map();
        node.style = { props, setProperty: (name, value) => props.set(name, value), removeProperty: (name) => props.delete(name) };
        return node;
    };
    return doc;
};

const parseRules = (css) => {
    const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [];
    let depth = 0;
    let start = 0;
    let at = null;
    let selector = '';
    for (let i = 0; i < text.length; i += 1) {
        if (text[i] === '{') {
            const head = text.slice(start, i).trim();
            if (depth === 0 && head.startsWith('@')) at = head;
            else selector = head;
            depth += 1;
            start = i + 1;
        } else if (text[i] === '}') {
            if (depth === (at ? 2 : 1)) rules.push({ at, selector, body: text.slice(start, i).trim() });
            depth -= 1;
            start = i + 1;
            if (depth === 0) at = null;
        } else if (text[i] === ';' && depth === 0) start = i + 1;
    }
    return rules;
};

const RULES = parseRules(fs.readFileSync(path.join(RENDERER, 'styles.css'), 'utf8'));
const selectorsOf = (rule) => rule.selector.split(',').map((s) => s.trim());
const declarations = (body) => Object.fromEntries(body.split(';').map((d) => d.split(/:(.*)/s).map((s) => (s || '').trim())).filter(([name]) => name));
const ruleFor = (selector) => RULES.find((rule) => !rule.at && selectorsOf(rule).includes(selector));
const TOKENS = declarations(ruleFor(':root').body);

const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
};

describe('a face from a name', () => {
    it('makes every lead blue and no helper blue', () => {
        ['Planner', 'Coordinator', 'Lead', 'Anyone at all', ''].forEach((name) => expect(Faces.lookOf(name, { lead: true }).colour).toBe('blue'));
        [...USUAL_HELPERS, 'Translator', 'Scheduler', 'Fact finder', 'Zoë'].forEach((name) => expect(Faces.lookOf(name).colour).not.toBe('blue'));
        expect(Faces.HELPER_COLOURS).not.toContain(Faces.LEAD_COLOUR);
    });

    it('keeps an agent\'s shape whether it leads or helps, however its name is typed', () => {
        USUAL_HELPERS.forEach((name) => {
            expect(Faces.lookOf(name, { lead: true }).shape).toBe(Faces.lookOf(name).shape);
            expect(Faces.lookOf(`  ${name.toUpperCase()} `)).toEqual(Faces.lookOf(name));
        });
    });

    it('gives the seven usual helpers seven different shapes and seven different colours', () => {
        const looks = USUAL_HELPERS.map((name) => Faces.lookOf(name));
        expect(new Set(looks.map((look) => look.shape)).size).toBe(7);
        expect(new Set(looks.map((look) => look.colour)).size).toBe(7);
    });

    it('spreads other names over every shape and colour it has', () => {
        const looks = Array.from({ length: 400 }, (_, i) => Faces.lookOf(`Agent ${i}`));
        expect(new Set(looks.map((look) => look.shape))).toEqual(new Set(Faces.SHAPE_NAMES));
        expect(new Set(looks.map((look) => look.colour))).toEqual(new Set(Faces.HELPER_COLOURS));
    });
});

describe('a face\'s mood', () => {
    it('has a look for every mood the team screen can show', () => {
        expect([...TeamView.MOODS].sort()).toEqual([...Faces.MOODS].sort());
    });

    it('moves only while the agent reads, looks, writes, checks, talks or asks', () => {
        expect(Faces.MOODS.filter(Faces.moves)).toEqual(['reading', 'searching', 'writing', 'checking', 'talking', 'asking']);
        expect(Faces.moves('dancing')).toBe(false);
    });

    it('shows ready for a mood it does not know', () => {
        expect(Faces.moodOf('dancing')).toBe('ready');
        expect(Faces.node(createDocument(''), 'Writer', { mood: 'dancing' }).getAttribute('data-mood')).toBe('ready');
    });
});

describe('the face itself', () => {
    it('is hidden from screen readers and carries its shape, colour, size and mood', () => {
        const face = Faces.node(createDocument(''), 'Writer', { size: 'lg', mood: 'writing', live: true });
        const look = Faces.lookOf('Writer');
        expect(classesOf(face)).toEqual(['avatar', 'bot', `bot--${look.shape}`, `bot--${look.colour}`, 'avatar--lg', 'bot--live']);
        expect(face.getAttribute('aria-hidden')).toBe('true');
        expect(face.getAttribute('data-mood')).toBe('writing');
        const inner = face.firstChild;
        expect(inner.className).toBe('bot__inner');
        expect(inner.children.map((part) => part.className)).toEqual(['bot__body', 'bot__eyes', 'bot__mouth']);
        expect(inner.children[1].children.map((part) => part.className)).toEqual(['bot__eye', 'bot__eye']);
    });

    it('takes the sizes of the round avatars it replaces', () => {
        const doc = createDocument('');
        expect(['sm', 'lg', 'xl'].map((size) => classesOf(Faces.node(doc, 'Writer', { size })).includes(`avatar--${size}`))).toEqual([true, true, true]);
        ['', 'huge'].forEach((size) => expect(classesOf(Faces.node(doc, 'Writer', { size })).some((c) => c.startsWith('avatar--'))).toBe(false));
    });

    it('marks an agent that is off, a face that stays still, and eyes that open once', () => {
        const doc = recordingDocument();
        expect(classesOf(Faces.node(doc, 'Writer', { off: true }))).toContain('bot--off');
        expect(classesOf(Faces.node(doc, 'Writer', { mood: 'writing' }))).not.toContain('bot--live');
        const waking = Faces.node(doc, '', { look: { shape: 'bloom', colour: 'violet' }, mood: 'ready', wake: 280 });
        expect(classesOf(waking)).toEqual(expect.arrayContaining(['bot--bloom', 'bot--violet', 'bot--wake']));
        expect(waking.style.props.get('--bot-wake')).toBe('280ms');
        expect(Faces.node(doc, 'Writer').style.props.has('--bot-wake')).toBe(false);
    });

    it('blinks at its own moment, the same one in every window', () => {
        const doc = recordingDocument();
        const delayOf = (name) => Faces.node(doc, name).style.props.get('--bot-delay');
        USUAL_HELPERS.forEach((name) => {
            expect(delayOf(name)).toMatch(/^-\d+ms$/);
            expect(Math.abs(parseInt(delayOf(name), 10))).toBeLessThan(3600);
            expect(delayOf(name)).toBe(delayOf(name));
        });
        expect(new Set(USUAL_HELPERS.map(delayOf)).size).toBe(USUAL_HELPERS.length);
    });

    it('draws every outline once per window, in box units', () => {
        const doc = createDocument('');
        Faces.node(doc, 'Writer');
        Faces.node(doc, 'Checker');
        const sheets = doc.body.children.filter((child) => child.getAttribute('class') === 'bot-shapes');
        expect(sheets).toHaveLength(1);
        expect(sheets[0].getAttribute('aria-hidden')).toBe('true');
        const clips = sheets[0].querySelectorAll('clipPath');
        expect(clips.map((clip) => clip.id)).toEqual(Faces.SHAPE_NAMES.map((name) => `bot-shape-${name}`));
        clips.forEach((clip) => {
            expect(clip.getAttribute('clipPathUnits')).toBe('objectBoundingBox');
            expect(clip.children.length).toBeGreaterThan(0);
            clip.children.forEach((part) => expect(part.getAttribute('transform')).toBe('scale(0.01)'));
        });
        const other = createDocument('');
        Faces.node(other, 'Writer');
        expect(other.body.children.filter((child) => child.getAttribute('class') === 'bot-shapes')).toHaveLength(1);
    });

    it('changes only its mood when repainted, and only when the mood changed', () => {
        const face = Faces.node(createDocument(''), 'Writer', { mood: 'reading', live: true });
        const classes = face.className;
        Faces.paint(face, 'talking');
        expect(face.getAttribute('data-mood')).toBe('talking');
        expect(face.className).toBe(classes);
        const set = jest.spyOn(face, 'setAttribute');
        Faces.paint(face, 'talking');
        expect(set).not.toHaveBeenCalled();
        Faces.paint(face, 'dancing');
        expect(face.getAttribute('data-mood')).toBe('ready');
        expect(() => Faces.paint(null, 'ready')).not.toThrow();
    });
});

describe('the faces\' styles', () => {
    it('has an outline for every shape and a palette for every colour', () => {
        Faces.SHAPE_NAMES.forEach((shape) => expect(declarations(ruleFor(`.bot--${shape}`).body)['--bot-clip']).toBe(`url(#bot-shape-${shape})`));
        [...Faces.COLOURS, 'off'].forEach((colour) => {
            expect(declarations(ruleFor(`.bot--${colour}`).body)).toMatchObject({
                '--bot-hi': `var(--bot-${colour}-hi)`, '--bot-base': `var(--bot-${colour})`, '--bot-deep': `var(--bot-${colour}-deep)`,
            });
            ['-hi', '', '-deep'].forEach((part) => expect(TOKENS[`--bot-${colour}${part}`]).toMatch(/^#[0-9A-F]{6}$/));
        });
    });

    it('keeps the eyes at 3:1 or more against every face colour, and an off face\'s eyes against grey', () => {
        const low = [];
        Faces.COLOURS.forEach((colour) => ['-hi', '', '-deep'].forEach((part) => {
            const ratio = contrast(TOKENS['--bot-eye'], TOKENS[`--bot-${colour}${part}`]);
            if (ratio < 3) low.push(`${colour}${part} ${ratio.toFixed(2)}`);
        }));
        expect(declarations(ruleFor('.bot--off').body)['--bot-eye']).toBe('var(--ink-2)');
        ['-hi', '', '-deep'].forEach((part) => {
            const ratio = contrast(TOKENS['--ink-2'], TOKENS[`--bot-off${part}`]);
            if (ratio < 3) low.push(`off${part} ${ratio.toFixed(2)}`);
        });
        expect(low).toEqual([]);
    });

    it('keeps moving only for the moods that move, and only on a live face', () => {
        const live = (mood) => RULES.filter((rule) => !rule.at && selectorsOf(rule).some((s) => s.startsWith(`.bot--live[data-mood="${mood}"]`)));
        Faces.MOODS.forEach((mood) => {
            const endless = live(mood).filter((rule) => /\binfinite\b/.test(declarations(rule.body).animation || ''));
            expect([mood, endless.length > 0]).toEqual([mood, Faces.moves(mood)]);
        });
        RULES.filter((rule) => !rule.at && /animation:/.test(rule.body) && selectorsOf(rule).some((s) => s.startsWith('.bot')))
            .forEach((rule) => selectorsOf(rule).forEach((s) => expect(s).toMatch(/^\.bot--(live|wake)\b/)));
    });

    it('animates only transforms, so a moving face never makes the page lay out again', () => {
        const frames = RULES.filter((rule) => rule.at && rule.at.startsWith('@keyframes bot-'));
        expect(frames.length).toBeGreaterThan(0);
        frames.forEach((rule) => expect(Object.keys(declarations(rule.body))).toEqual(['transform']));
    });

    it('stops every face on a still stage, with motion off, and when Windows asks for less motion', () => {
        expect(declarations(ruleFor('.stage--still *').body).animation).toBe('none !important');
        expect(declarations(ruleFor('.motion-off .bot *').body).animation).toBe('none !important');
        const calm = RULES.find((rule) => rule.at === '@media (prefers-reduced-motion: reduce)' && selectorsOf(rule).includes('*'));
        expect(declarations(calm.body).animation).toBe('none !important');
    });
});

const ROSTER = [{ key: 'lead', name: 'Planner', role: 'lead' }, { key: 'writer', name: 'Writer', role: 'helper' }];
const TEAM = { runId: 'run-1', teamId: 'team-1', teamName: 'Blog team', note: '', roster: ROSTER, left: [], atOnce: 3 };
const STATE = {
    phase: 'connected', setupDone: true, setupStep: 'done', workspace: 'http://localhost:4000', workspaceName: 'Acme',
    claude: { phase: 'ready' }, folder: { path: 'D:\\Agents' }, agents: { phase: 'ok', list: [] }, teams: { phase: 'ok', list: [] },
    jobs: { phase: 'working', runId: 'run-1', team: TEAM }, motion: true,
};
const step = (agent, kind, extra = {}) => ({ runId: 'run-1', step: { type: 'step', agent, kind, ...extra } });

const openTeamScreen = async (state = STATE) => {
    const handlers = {};
    const known = {
        state: async () => state,
        talkState: async () => null,
        jobSteps: async () => ({ runId: 'run-1', team: TEAM, steps: [step('lead', 'reading', { file: 'brief.txt' }).step], lastStepAt: T0 }),
    };
    const agents = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => {
                if (known[name]) return known[name](...args);
                if (name.startsWith('on')) { handlers[name] = args[0]; return undefined; }
                return Promise.resolve(null);
            };
        },
    });
    const ui = loadRenderer({ agents });
    ui.clock.now = T0;
    await ui.settle();
    handlers.onGo('team');
    await ui.settle();
    return { ui, handlers };
};

describe('faces on the team screen', () => {
    it('moves each agent\'s face with its mood and repaints the same face for each step', async () => {
        const { ui, handlers } = await openTeamScreen();
        const [lead, writer] = ui.byId('team-faces').querySelectorAll('.bot');
        expect(classesOf(lead)).toEqual(expect.arrayContaining(['bot--live', `bot--${Faces.lookOf('Planner').shape}`, 'bot--blue']));
        expect(classesOf(writer)).toEqual(expect.arrayContaining(['bot--live', `bot--${Faces.lookOf('Writer').colour}`]));
        expect([lead.getAttribute('data-mood'), writer.getAttribute('data-mood')]).toEqual(['reading', 'asleep']);
        handlers.onStep(step('lead', 'helperStarts', { helper: 'writer', text: 'Write the post.' }));
        handlers.onStep(step('writer', 'writing', { file: 'post.md' }));
        ui.paint();
        const [leadNow, writerNow] = ui.byId('team-faces').querySelectorAll('.bot');
        expect(leadNow).toBe(lead);
        expect(writerNow).toBe(writer);
        expect(writer.getAttribute('data-mood')).toBe('writing');
    });

    it('keeps every face still while Windows animation effects are off', async () => {
        const moving = await openTeamScreen();
        expect(moving.ui.document.body.classList.contains('motion-off')).toBe(false);
        expect(moving.ui.byId('team-stage').classList.contains('stage--still')).toBe(false);
        const still = await openTeamScreen({ ...STATE, motion: false });
        expect(still.ui.document.body.classList.contains('motion-off')).toBe(true);
        expect(still.ui.byId('team-stage').classList.contains('stage--still')).toBe(true);
    });

    it('moves the close-up face with the agent and stops it after three minutes with no step', async () => {
        const { ui, handlers } = await openTeamScreen();
        ui.byId('team-faces').querySelectorAll('.member__open').find((button) => button.textContent === 'Writer').click();
        await ui.settle();
        expect(ui.byId('page-closeUp').hidden).toBe(false);
        const face = ui.byId('closeup-face').firstChild;
        expect(classesOf(face)).toEqual(expect.arrayContaining(['bot--live', 'avatar--lg', `bot--${Faces.lookOf('Writer').shape}`]));
        handlers.onStep(step('lead', 'helperStarts', { helper: 'writer', text: 'Write the post.' }));
        handlers.onStep(step('writer', 'writing', { file: 'post.md' }));
        ui.paint();
        await ui.settle();
        expect(ui.byId('closeup-face').firstChild).toBe(face);
        expect(face.getAttribute('data-mood')).toBe('writing');
        expect(ui.byId('closeup-face').classList.contains('stage--still')).toBe(false);
        ui.clock.now = T0 + TeamView.SLOW_MS + 1000;
        ui.tick();
        expect(ui.byId('closeup-face').classList.contains('stage--still')).toBe(true);
    });
});

const welcomeState = (setupStep) => ({
    phase: 'signedOut', setupDone: false, setupStep, folderChosen: false, claude: { phase: 'checking' },
    folder: { path: 'C:\\Users\\you\\Documents\\AlianHub Agents', isDefault: true, ok: true },
    agents: { phase: 'idle', list: [] }, teams: { phase: 'idle', list: [] }, questions: { phase: 'idle', list: [], count: 0 }, jobs: { phase: 'idle' }, motion: true,
});

const openWelcome = async (setupStep) => {
    const handlers = {};
    const agents = new Proxy({}, {
        get: (target, name) => {
            if (typeof name !== 'string' || name === 'then') return undefined;
            return (...args) => {
                if (name === 'state') return Promise.resolve(welcomeState(setupStep));
                if (name.startsWith('on')) { handlers[name] = args[0]; return undefined; }
                return Promise.resolve(null);
            };
        },
    });
    const ui = loadRenderer({ agents });
    const make = ui.document.createElement;
    ui.document.createElement = (tag) => {
        const node = make(tag);
        const props = new Map();
        node.style = { props, setProperty: (name, value) => props.set(name, value), removeProperty: (name) => props.delete(name) };
        return node;
    };
    await ui.settle();
    return { ui, handlers, faces: () => ui.byId('welcome-faces').querySelectorAll('.bot') };
};

describe('faces on the first start', () => {
    it('shows a made-up team of five asleep, with the blue lead in the middle', async () => {
        const { ui, faces } = await openWelcome('asleep');
        expect(ui.byId('view-welcome').hidden).toBe(false);
        expect(faces().map((face) => face.getAttribute('data-mood'))).toEqual(Array(5).fill('asleep'));
        expect(faces().filter((face) => classesOf(face).includes('bot--blue'))).toEqual([faces()[2]]);
        expect(faces().every((face) => classesOf(face).includes('avatar--lg') && !classesOf(face).includes('bot--wake'))).toBe(true);
    });

    it('opens the sleeping eyes one after another when the team wakes up', async () => {
        const { ui, handlers, faces } = await openWelcome('asleep');
        handlers.onState(welcomeState('awake'));
        await ui.settle();
        expect(faces().map((face) => face.getAttribute('data-mood'))).toEqual(Array(5).fill('ready'));
        expect(faces().every((face) => classesOf(face).includes('bot--wake'))).toBe(true);
        expect(faces().map((face) => face.style.props.get('--bot-wake'))).toEqual(['140ms', '280ms', '420ms', '560ms', '700ms']);
    });

    it('shows the eyes open without the wake when the app starts awake', async () => {
        const { faces } = await openWelcome('awake');
        expect(faces().map((face) => face.getAttribute('data-mood'))).toEqual(Array(5).fill('ready'));
        expect(faces().some((face) => classesOf(face).includes('bot--wake'))).toBe(false);
    });
});

const trayState = ({ writer = 'writing', lastStepAt = T0, motion = true, members = null } = {}) => ({
    phase: 'connected', paused: false, jobPhase: 'working', agentName: 'Writer', note: 'Write the post', line: '',
    members: members || [{ key: 'lead', name: 'Planner', mood: 'ready', lead: true, line: '' }, { key: 'writer', name: 'Writer', mood: writer, lead: false, line: '' }],
    liveTeamId: 'team-1', teams: [], questions: [], shortcut: null, motion, lastStepAt,
});

const openSmall = async ({ kind, state, question = null }) => {
    const document = createDocument(fs.readFileSync(path.join(RENDERER, 'small.html'), 'utf8'));
    const clock = { now: T0 };
    const timers = [];
    let push = null;
    const small = new Proxy({ strings: async () => strings, state: async () => state, question: async () => question, onState: (fn) => { push = fn; } }, {
        get: (target, name) => target[name] || (() => Promise.resolve(null)),
    });
    const context = {
        document, console, URLSearchParams, Intl, navigator: { language: 'en' }, location: { search: `?kind=${kind}&proposalId=p1` }, small, testClock: clock,
        addEventListener: () => {},
        setTimeout: (fn, ms) => timers.push({ fn, at: clock.now + ms }),
        clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; },
    };
    context.window = context;
    vm.createContext(context);
    vm.runInContext('Date.now = () => testClock.now;', context);
    ['icons.js', 'chatText.js', 'teamView.js', 'faces.js', 'small.js'].forEach((file) => vm.runInContext(fs.readFileSync(path.join(RENDERER, file), 'utf8'), context, { filename: file }));
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
    const runTimers = () => timers.forEach((timer) => {
        if (!timer.fn || timer.at > clock.now) return;
        const { fn } = timer;
        timer.fn = null;
        fn();
    });
    return { document, byId: (id) => document.getElementById(id), push: (next) => push(next), clock, runTimers };
};

describe('faces in the tray window and the pop-up', () => {
    it('shows each member\'s moving face and repaints a new mood without rebuilding the row', async () => {
        const tray = await openSmall({ kind: 'tray', state: trayState() });
        const [leadRow, writerRow] = tray.byId('tray-faces').children;
        expect(classesOf(leadRow.firstChild)).toEqual(expect.arrayContaining(['bot--live', 'avatar--sm', 'bot--blue']));
        const face = writerRow.firstChild;
        expect(classesOf(face)).toEqual(expect.arrayContaining(['bot--live', 'avatar--sm', `bot--${Faces.lookOf('Writer').colour}`]));
        expect(face.getAttribute('data-mood')).toBe('writing');
        tray.push(trayState({ writer: 'happy' }));
        expect(tray.byId('tray-faces').children[1]).toBe(writerRow);
        expect(writerRow.firstChild).toBe(face);
        expect(face.getAttribute('data-mood')).toBe('happy');
        expect(writerRow.textContent).toContain(strings.team.moods.happy);
        tray.push(trayState({ members: [{ key: 'scout', name: 'Scout', mood: 'reading', lead: false, line: '' }] }));
        expect(tray.byId('tray-faces').children.map((row) => row.firstChild.getAttribute('data-mood'))).toEqual(['reading']);
    });

    it('stops the tray faces after three minutes with no step, like the team screen, until the next step', async () => {
        const tray = await openSmall({ kind: 'tray', state: trayState() });
        expect(tray.byId('tray-faces').classList.contains('stage--still')).toBe(false);
        tray.clock.now = T0 + TeamView.SLOW_MS - 1000;
        tray.runTimers();
        expect(tray.byId('tray-faces').classList.contains('stage--still')).toBe(false);
        tray.clock.now = T0 + TeamView.SLOW_MS + 1000;
        tray.runTimers();
        expect(tray.byId('tray-faces').classList.contains('stage--still')).toBe(true);
        tray.push(trayState({ lastStepAt: tray.clock.now }));
        expect(tray.byId('tray-faces').classList.contains('stage--still')).toBe(false);
    });

    it('keeps the tray faces still while Windows animation effects are off', async () => {
        const tray = await openSmall({ kind: 'tray', state: trayState({ motion: false }) });
        expect(tray.document.body.classList.contains('motion-off')).toBe(true);
        tray.push(trayState());
        expect(tray.document.body.classList.contains('motion-off')).toBe(false);
    });

    it('shows the asking face of the agent who asks, in the lead\'s blue when that agent leads', async () => {
        const ask = (agentName) => ({ proposalId: 'p1', agentName, yesKind: 'comment', undoable: true, title: 'A question', text: 'A question' });
        const fromLead = await openSmall({ kind: 'popup', state: trayState(), question: ask('Planner') });
        const leadFace = fromLead.byId('popup-face').firstChild;
        expect(classesOf(leadFace)).toEqual(expect.arrayContaining(['bot--live', 'bot--blue']));
        expect(leadFace.getAttribute('data-mood')).toBe('asking');
        const fromHelper = await openSmall({ kind: 'popup', state: trayState(), question: ask('Writer') });
        expect(classesOf(fromHelper.byId('popup-face').firstChild)).toContain(`bot--${Faces.lookOf('Writer').colour}`);
    });
});

describe('a team\'s lead is blue in every list', () => {
    /* The shapes AlianHub sends: an agent's own role is usually empty, and the team names its lead. */
    const MAYA = '6f00000000000000000000a1';
    const RAVI = '6f00000000000000000000a2';
    const serverState = () => ({
        ...STATE,
        jobs: { phase: 'idle' },
        agents: { phase: 'ok', list: [
            { _id: MAYA, name: 'Maya', role: null, description: 'Plans the website work', on: true, heldBack: null, mine: true },
            { _id: RAVI, name: 'Ravi', role: null, description: 'Writes the pages', on: true, heldBack: null, mine: true },
        ] },
        teams: { phase: 'ok', list: [{
            _id: '6f00000000000000000000b1', name: 'Website', leadId: MAYA, helperIds: [RAVI], openJobs: 0,
            agents: [{ _id: MAYA, name: 'Maya', role: 'lead', heldBack: null }, { _id: RAVI, name: 'Ravi', role: 'helper', heldBack: null }],
        }] },
    });

    it('draws the agent who leads a team blue in Your agents too, and its helpers in their own colour', async () => {
        const handlers = {};
        const agents = new Proxy({}, {
            get: (target, name) => {
                if (typeof name !== 'string' || name === 'then') return undefined;
                return (...args) => {
                    if (name === 'state') return Promise.resolve(serverState());
                    if (name.startsWith('on')) { handlers[name] = args[0]; return undefined; }
                    return Promise.resolve(null);
                };
            },
        });
        const ui = loadRenderer({ agents });
        await ui.settle();
        const faceIn = (card) => card.querySelectorAll('.bot')[0];
        const cards = ui.byId('agents-grid').querySelectorAll('.agent');
        expect(cards.map((card) => card.querySelectorAll('.agent__name')[0].textContent)).toEqual(['Maya', 'Ravi']);
        expect(classesOf(faceIn(cards[0]))).toContain('bot--blue');
        expect(classesOf(faceIn(cards[1]))).not.toContain('bot--blue');
        expect(classesOf(faceIn(cards[1]))).toContain(`bot--${Faces.lookOf('Ravi').colour}`);
    });
});

describe('faces in the list of agents', () => {
    it('turn a lead blue once the teams are known', async () => {
        const agents = { phase: 'ok', list: [{ _id: 'a1', name: 'Planner', on: true }, { _id: 'a2', name: 'Writer', on: true }] };
        const team = { _id: 't1', name: 'Blog team', agents: [{ _id: 'a1', name: 'Planner', role: 'lead' }, { _id: 'a2', name: 'Writer', role: 'helper' }] };
        const app = await openApp({ state: signedIn({ agents, teams: { phase: 'loading', list: [] } }) });
        const blue = () => app.byId('agents-grid').querySelectorAll('.bot').map((face) => classesOf(face).includes('bot--blue'));
        expect(blue()).toEqual([false, false]);
        await app.push(signedIn({ agents, teams: { phase: 'ok', list: [team] } }));
        expect(blue()).toEqual([true, false]);
    });
});
