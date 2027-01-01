/* The pop-up by the clock: its text box leaves out the title shown above it, and it says whether the change can be undone. */
const strings = require('../agents-app/locales/en.json');
const TeamView = require('../agents-app/renderer/teamView');
const { heldWords } = require('../agents-app/renderer/waitView');
const { loadSmall } = require('./support/agentsRenderer');

const PROPOSAL = '6f00000000000000000000c1';
const TITLE = 'Planner wants to send an email to Sam at Pebble & Pine';
const BODY = 'To: sam@pebble-and-pine.example\nSubject: Coupon codes at checkout';
const EMAIL = { proposalId: PROPOSAL, agentName: 'Planner', yesKind: 'email', undoable: false, title: TITLE, text: `${TITLE}\n\n${BODY}`, where: { kind: 'app', name: 'Gmail' } };

const openPopup = async (question, answers = {}) => loadSmall({ kind: 'popup', proposalId: PROPOSAL, answers: { question: (id) => (id === PROPOSAL ? question : null), ...answers } });

beforeEach(() => jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] }));
afterEach(() => jest.useRealTimers());

describe('the pop-up by the clock', () => {
    it('takes no press for a second after it opens, so a press meant for the one before it answers nothing', async () => {
        const popup = await openPopup(EMAIL);
        const buttons = ['popup-yes', 'popup-change', 'popup-no', 'popup-later', 'popup-look', 'popup-change-send'];
        expect(buttons.every((id) => popup.byId(id).disabled)).toBe(true);
        expect(popup.focused()).toBe(TITLE);
        await popup.press('popup-yes');
        popup.byId('popup-words').value = 'Shorter';
        popup.submit('popup-change-form');
        jest.advanceTimersByTime(900);
        popup.fire('focus');
        jest.advanceTimersByTime(900);
        await popup.press('popup-yes');
        expect([...popup.called('answer'), ...popup.called('change'), ...popup.called('hide')]).toEqual([]);

        jest.advanceTimersByTime(200);
        popup.fire('focus');
        expect(buttons.some((id) => popup.byId(id).disabled)).toBe(false);
        await popup.press('popup-yes');
        expect(popup.called('answer')).toEqual([[PROPOSAL, true]]);
    });

    it('sends one answer, and can be answered again when it did not arrive', async () => {
        let arrive;
        const popup = await openPopup(EMAIL, { answer: () => new Promise((resolve) => { arrive = resolve; }) });
        jest.advanceTimersByTime(1100);
        await popup.press('popup-yes');
        await popup.press('popup-yes');
        await popup.press('popup-no');
        expect(popup.called('answer')).toEqual([[PROPOSAL, true]]);
        arrive({ outcome: 'failed' });
        await popup.settle();
        expect(popup.byId('popup-message').textContent).toBe(strings.needs.failedAnswer);
        expect(popup.focused()).toBe(strings.needs.yes);
        expect(popup.called('hide')).toEqual([]);
        await popup.press('popup-no');
        arrive({ outcome: 'ok' });
        await popup.settle();
        expect(popup.called('answer')).toEqual([[PROPOSAL, true], [PROPOSAL, false]]);
        expect(popup.called('hide')).toHaveLength(1);
        expect(popup.byId('popup-yes').disabled).toBe(true);
    });

    it('says that an answer given in the Windows message did not arrive, as long as the question is open', async () => {
        const open = (failed, question = EMAIL) => loadSmall({ kind: 'popup', proposalId: PROPOSAL, failed, answers: { question: () => question } });
        expect((await open('failed')).byId('popup-message').textContent).toBe(strings.needs.failedAnswer);
        expect((await open('refused')).byId('popup-message').textContent).toBe(strings.needs.notAllowed);
        expect((await open('')).byId('popup-message').textContent).toBe('');
        const answered = await open('failed', null);
        expect(answered.byId('popup-title').textContent).toBe(strings.small.gone);
        expect(answered.byId('popup-message').hidden).toBe(true);
    });

    it('says why a change can\'t be made now, and keeps the words of it', async () => {
        const results = [{ outcome: 'held', key: heldWords('personal_off') }, { outcome: 'refused', code: 'words' }, { outcome: 'refused' }, { outcome: 'failed' }];
        const popup = await openPopup(EMAIL, { change: () => results.shift() });
        jest.advanceTimersByTime(1100);
        await popup.press('popup-change');
        popup.byId('popup-words').value = 'Shorter';
        for (const words of [strings.wait.personalBody, strings.needs.wordsEmpty, strings.needs.notAllowed, strings.needs.failedAnswer]) {
            popup.submit('popup-change-form');
            await popup.settle();
            expect(popup.byId('popup-message').textContent).toBe(words);
            expect(popup.byId('popup-words').value).toBe('Shorter');
        }
        expect(popup.called('change')).toEqual(Array(4).fill([PROPOSAL, 'Shorter']));
    });

    it('shows the title once: the text box starts after it', async () => {
        const { byId } = await openPopup(EMAIL);
        expect(byId('popup-title').textContent).toBe(TITLE);
        expect(byId('popup-text').textContent).toBe(BODY);
        expect(byId('popup-text').hidden).toBe(false);
    });

    it('says an email cannot be undone, in the words and warning look of the Inbox, and the Yes button points to it', async () => {
        const { byId } = await openPopup(EMAIL);
        expect(byId('popup-undo').textContent).toBe(strings.needs.notUndoable);
        expect(byId('popup-undo').className).toBe('question__undo question__undo--no');
        expect(byId('popup-undo').querySelector('svg')).not.toBeNull();
        expect(byId('popup-undo').hidden).toBe(false);
        expect(byId('popup-yes').getAttribute('aria-describedby')).toBe('popup-undo');
    });

    it('says a change that can be undone can be undone in AlianHub afterwards', async () => {
        const { byId } = await openPopup({ ...EMAIL, undoable: true, yesKind: 'comment' });
        expect(byId('popup-undo').textContent).toBe(strings.needs.undoable);
        expect(byId('popup-undo').className).toBe('question__undo');
    });

    it('leaves out the text box when the question is only its title', async () => {
        const { byId } = await openPopup({ ...EMAIL, text: TITLE });
        expect(byId('popup-text').textContent).toBe('');
        expect(byId('popup-text').hidden).toBe(true);
    });

    it('shows only that the question has gone once it is answered elsewhere', async () => {
        const { byId } = await openPopup(null);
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
