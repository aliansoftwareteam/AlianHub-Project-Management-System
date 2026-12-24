/* The pop-up by the clock: its text box leaves out the title shown above it, and it says whether the change can be undone. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const strings = require('../agents-app/locales/en.json');
const TeamView = require('../agents-app/renderer/teamView');
const { createDocument } = require('./support/agentsRenderer');

const PROPOSAL = '6f00000000000000000000c1';
const TITLE = 'Planner wants to send an email to Sam at Pebble & Pine';
const BODY = 'To: sam@pebble-and-pine.example\nSubject: Coupon codes at checkout';
const EMAIL = { proposalId: PROPOSAL, agentName: 'Planner', yesKind: 'email', undoable: false, title: TITLE, text: `${TITLE}\n\n${BODY}`, where: { kind: 'app', name: 'Gmail' } };

const openPopup = async (question) => {
    const renderer = path.join(__dirname, '..', 'agents-app', 'renderer');
    const document = createDocument(fs.readFileSync(path.join(renderer, 'small.html'), 'utf8'));
    const small = new Proxy({ strings: async () => strings, question: async (id) => (id === PROPOSAL ? question : null) }, {
        get: (target, name) => target[name] || (() => Promise.resolve(null)),
    });
    const context = { document, console, setTimeout, clearTimeout, URLSearchParams, Intl, navigator: { language: 'en' }, location: { search: `?kind=popup&proposalId=${PROPOSAL}` }, small };
    context.window = context;
    vm.createContext(context);
    ['icons.js', 'chatText.js', 'teamView.js', 'faces.js', 'small.js'].forEach((file) => vm.runInContext(fs.readFileSync(path.join(renderer, file), 'utf8'), context, { filename: file }));
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
    return (id) => document.getElementById(id);
};

describe('the pop-up by the clock', () => {
    it('shows the title once: the text box starts after it', async () => {
        const byId = await openPopup(EMAIL);
        expect(byId('popup-title').textContent).toBe(TITLE);
        expect(byId('popup-text').textContent).toBe(BODY);
        expect(byId('popup-text').hidden).toBe(false);
    });

    it('says an email cannot be undone, in the words and warning look of Needs you, and the Yes button points to it', async () => {
        const byId = await openPopup(EMAIL);
        expect(byId('popup-undo').textContent).toBe(strings.needs.notUndoable);
        expect(byId('popup-undo').className).toBe('question__undo question__undo--no');
        expect(byId('popup-undo').querySelector('svg')).not.toBeNull();
        expect(byId('popup-undo').hidden).toBe(false);
        expect(byId('popup-yes').getAttribute('aria-describedby')).toBe('popup-undo');
    });

    it('says a change that can be undone can be undone in AlianHub afterwards', async () => {
        const byId = await openPopup({ ...EMAIL, undoable: true, yesKind: 'comment' });
        expect(byId('popup-undo').textContent).toBe(strings.needs.undoable);
        expect(byId('popup-undo').className).toBe('question__undo');
    });

    it('leaves out the text box when the question is only its title', async () => {
        const byId = await openPopup({ ...EMAIL, text: TITLE });
        expect(byId('popup-text').textContent).toBe('');
        expect(byId('popup-text').hidden).toBe(true);
    });

    it('shows only that the question has gone once it is answered elsewhere', async () => {
        const byId = await openPopup(null);
        expect(byId('popup-title').textContent).toBe(strings.small.gone);
        ['popup-text', 'popup-undo', 'popup-actions', 'popup-change-form'].forEach((id) => expect(byId(id).hidden).toBe(true));
    });
});

describe('a question\'s body', () => {
    it('drops the title only where the text starts with it', () => {
        expect(TeamView.questionBody({ title: TITLE, text: `${TITLE}\n\n${BODY}` })).toBe(BODY);
        expect(TeamView.questionBody({ title: 'Something else', text: BODY })).toBe(BODY);
        expect(TeamView.questionBody({ text: BODY })).toBe(BODY);
        expect(TeamView.questionBody(null)).toBe('');
    });
});
