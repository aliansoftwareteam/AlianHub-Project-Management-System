/* A question from the team, in the Inbox and beside the talk: one press answers one question, and what the person types into it stays. */
const strings = require('../agents-app/locales/en.json');
const { openApp, signedIn } = require('./support/agentsRenderer');

const RUN = '6f00000000000000000000a1';
const WRITER = '6f00000000000000000000d1';
const ask = (id, title, more = {}) => ({
    proposalId: id, runId: RUN, agentId: WRITER, agentName: 'Writer', title, text: title, where: { kind: 'task', name: 'Reply to Sam' },
    yesKind: 'comment', undoable: true, createdAt: '2026-12-01T09:00:00.000Z', ...more,
});
const COMMENT = ask('6f00000000000000000000c1', 'Post this comment');
const REMOVE = ask('6f00000000000000000000c2', 'Delete the old tasks', { yesKind: 'delete', undoable: false });
const SOLO = { runId: RUN, teamId: null, teamName: '', note: 'Reply to Sam', roster: [{ key: 'lead', agentId: WRITER, name: 'Writer', role: 'lead' }], left: [], atOnce: 3 };

const waiting = (...list) => signedIn({
    jobs: { phase: 'working', runId: RUN, agentName: 'Writer', team: SOLO },
    questions: { phase: 'ok', list, count: list.length },
});

const answersWith = (more = {}) => ({ jobSteps: () => ({ runId: RUN, team: SOLO, steps: [], lastStepAt: 0 }), ...more });

/* AlianHub closes a question before the answer comes back, so the list is a question shorter by then. */
const opened = async (where, { list = [COMMENT, REMOVE], left = [REMOVE], answers = {} } = {}) => {
    const app = await openApp({
        state: waiting(...list),
        answers: answersWith({
            answerQuestion: () => { app.handlers.onState(waiting(...left)); return { outcome: 'ok' }; },
            ...answers,
        }),
    });
    if (where === 'needs') app.goTo('needs');
    else app.handlers.onGo('team');
    await app.settle();
    const box = app.byId(where === 'needs' ? 'needs-one' : 'talk-log');
    const button = (text) => box.querySelectorAll('button').find((node) => node.textContent === text);
    return {
        ...app,
        button,
        title: () => box.querySelectorAll('.question__title')[0],
        field: () => box.querySelectorAll('input')[0],
        form: () => box.querySelectorAll('form')[0],
        said: () => app.byId(where === 'needs' ? 'needs-status' : 'talk-message').textContent,
        type: (text) => {
            const field = box.querySelectorAll('input')[0];
            field.value = text;
            field.dispatchEvent({ type: 'input' });
        },
    };
};

const YES = strings.needs.yesBy.comment;
const YES_DELETE = strings.needs.yesBy.delete;

beforeEach(() => jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] }));
afterEach(() => jest.useRealTimers());

describe.each(['needs', 'talk'])('a question in the window (%s)', (where) => {
    it('takes no press for a second when it follows one just answered, by mouse or by keyboard', async () => {
        const app = await opened(where);
        await app.press(app.button(YES));
        expect(app.title().textContent).toBe(REMOVE.title);
        expect(app.focused()).toBe(REMOVE.title);
        const buttons = [YES_DELETE, strings.needs.change, strings.needs.no];
        expect(buttons.map((text) => app.button(text).disabled)).toEqual([true, true, true]);
        await app.press(app.button(YES_DELETE));
        jest.advanceTimersByTime(900);
        await app.press(app.button(YES_DELETE));
        expect(app.called('answerQuestion')).toEqual([[COMMENT.proposalId, true]]);

        jest.advanceTimersByTime(200);
        expect(buttons.map((text) => app.button(text).disabled)).toEqual([false, false, false]);
        await app.press(app.button(YES_DELETE));
        expect(app.called('answerQuestion')).toEqual([[COMMENT.proposalId, true], [REMOVE.proposalId, true]]);
    });

    it('takes no press for a second either when another one takes its place by itself', async () => {
        const app = await opened(where);
        await app.push(waiting(REMOVE));
        await app.press(app.button(YES_DELETE));
        expect(app.called('answerQuestion')).toEqual([]);
        jest.advanceTimersByTime(1100);
        await app.press(app.button(YES_DELETE));
        expect(app.called('answerQuestion')).toEqual([[REMOVE.proposalId, true]]);
    });

    it('sends one answer while the first is on its way, and can be answered again when it did not arrive', async () => {
        let arrive;
        const app = await opened(where, { answers: { answerQuestion: () => new Promise((resolve) => { arrive = resolve; }) } });
        await app.press(app.button(YES));
        await app.press(app.button(YES));
        await app.press(app.button(strings.needs.no));
        expect(app.called('answerQuestion')).toHaveLength(1);
        arrive({ outcome: 'failed' });
        await app.settle();
        expect(app.said()).toBe(strings.needs.failedAnswer);
        expect(app.button(YES).disabled).toBe(false);
        expect(app.focused()).toBe(YES);
        await app.press(app.button(strings.needs.no));
        expect(app.called('answerQuestion')).toEqual([[COMMENT.proposalId, true], [COMMENT.proposalId, false]]);
    });

    it('keeps what the person types under "Change it" when another question comes, and when sending fails', async () => {
        const app = await opened(where, { list: [COMMENT], answers: { changeQuestion: () => ({ outcome: 'failed' }) } });
        await app.press(app.button(strings.needs.change));
        expect(app.focused()).toBe(app.field().id);
        app.type('Warmer, and mention the discount');
        await app.push(waiting(COMMENT, REMOVE));
        expect(app.field().value).toBe('Warmer, and mention the discount');
        expect(app.focused()).toBe(app.field().id);

        app.form().dispatchEvent({ type: 'submit' });
        await app.settle();
        expect(app.called('changeQuestion')).toEqual([[COMMENT.proposalId, 'Warmer, and mention the discount']]);
        expect(app.said()).toBe(strings.needs.failedAnswer);
        expect(app.field().value).toBe('Warmer, and mention the discount');

        await app.press(app.button(strings.needs.change));
        expect(Boolean(app.field())).toBe(false);
        await app.press(app.button(strings.needs.change));
        expect(app.field().value).toBe('Warmer, and mention the discount');
    });

    it('sends a change once, however often Enter is pressed', async () => {
        const app = await opened(where, { answers: { changeQuestion: () => new Promise(() => {}) } });
        await app.press(app.button(strings.needs.change));
        app.type('Shorter');
        app.form().dispatchEvent({ type: 'submit' });
        app.form().dispatchEvent({ type: 'submit' });
        await app.settle();
        expect(app.called('changeQuestion')).toEqual([[COMMENT.proposalId, 'Shorter']]);
    });
});

describe('the Inbox list', () => {
    it('can be answered at once after the person picks another question themselves', async () => {
        const app = await opened('needs');
        await app.press(app.byId('needs-list').querySelectorAll('button')[1]);
        expect(app.title().textContent).toBe(REMOVE.title);
        await app.press(app.button(YES_DELETE));
        expect(app.called('answerQuestion')).toEqual([[REMOVE.proposalId, true]]);
    });
});
