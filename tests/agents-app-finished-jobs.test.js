/* The page of a finished job and the last 7 days say what is so, also when AlianHub has nothing to show or can't be reached. */
const strings = require('../agents-app/locales/en.json');
const { openApp } = require('./support/agentsRenderer');

const RUN = '6f00000000000000000000c1';
const words = strings.result;
const here = (state = 'done') => ({
    runId: RUN, state, agentName: 'Anna', endedAt: 1800000000000, made: ['answer.md'], changed: [], folderShort: 'Agents', stepCount: 3,
    team: { teamName: 'Support', roster: [{ key: 'lead', name: 'Anna', role: 'lead' }] },
});
const JOB = { status: 'done', result: 'All answered.', comment: true, task: { _id: '6f00000000000000000000d1', name: 'Answer Sam' }, agents: [{ name: 'Anna', role: 'lead', actions: [] }] };

const openToday = async (answers) => {
    const app = await openApp({ answers });
    app.goTo('today');
    await app.settle();
    await app.settle();
    return app;
};

const openJob = async (answers) => {
    const app = await openToday({ recordings: () => [here()], ...answers });
    await app.press(app.byId('today-here').querySelectorAll('button')[0]);
    return { ...app, pressIn: (text) => app.press(app.byId('result-got').querySelectorAll('button').find((button) => button.textContent === text)) };
};

describe('the page of a finished job', () => {
    it.each(['gone', 'refused'])('says AlianHub has no answer that can be opened when it is %s, and still shows what is on this computer', async (outcome) => {
        const app = await openJob({ result: () => ({ outcome, job: null, local: here(), lessons: null }) });
        expect(app.byId('result-sub').textContent).toBe(words.subGone);
        expect(app.byId('result-title').textContent).toBe(words.titleNoName);
        expect(app.byId('result-got').textContent).toContain('answer.md');
        expect(app.byId('result-again').hidden).toBe(false);
        expect(app.byId('result-retry').hidden).toBe(true);
    });

    it.each(['gone', 'refused'])('offers no second try when it is %s and nothing of it is on this computer', async (outcome) => {
        const app = await openJob({ result: () => ({ outcome, job: null, local: null, lessons: null }) });
        expect(app.byId('result-sub').textContent).toBe(words.gone);
        expect(app.byId('result-retry').hidden).toBe(true);
    });

    it('still says a job was stopped when AlianHub has no answer for it', async () => {
        const app = await openJob({ result: () => ({ outcome: 'gone', job: null, local: here('stopped'), lessons: null }) });
        expect(app.byId('result-title').textContent).toBe('Anna’s job was stopped');
        expect(app.byId('result-sub').textContent).toBe(words.subGone);
    });

    it('says AlianHub can\'t be reached only when that is so', async () => {
        const kept = await openJob({ result: () => ({ outcome: 'failed', job: null, local: here(), lessons: null }) });
        expect(kept.byId('result-sub').textContent).toBe(words.subLocal);
        expect(kept.byId('result-title').textContent).toBe('Anna has an answer waiting');
        const nothing = await openJob({ result: () => ({ outcome: 'failed', job: null, local: null, lessons: null }) });
        expect(nothing.byId('result-sub').textContent).toBe(words.failed);
        expect(nothing.byId('result-retry').hidden).toBe(false);
    });

    it.each([
        ['the task', words.openTask, 'openTask', strings.needs.openFailed],
        ['the folder', words.openFolder, 'openFolder', words.folderGone],
        ['a file', words.openFile, 'openFile', words.fileGone],
    ])('says so when %s can\'t be opened, and takes it back when it can', async (what, button, call, message) => {
        let ok = false;
        const app = await openJob({ result: () => ({ outcome: 'ok', job: JOB, local: here(), lessons: null }), [call]: () => ({ ok }) });
        await app.pressIn(button);
        expect(app.byId('result-message').textContent).toBe(message);
        expect(app.byId('result-message').hidden).toBe(false);
        ok = true;
        await app.pressIn(button);
        expect(app.byId('result-message').hidden).toBe(true);
        expect(app.called(call)).toHaveLength(2);
    });
});

describe('the heading of the last 7 days', () => {
    const day = (done) => ({ outcome: 'ok', days: { to: '2026-10-02', agents: [{ agentId: 'a1', name: 'Anna', days: [{ date: '2026-10-02', done, failed: 0, stopped: 0 }], total: { done, failed: 0, stopped: 0 } }] } });

    it('counts nothing before the days are there', async () => {
        let arrive;
        const app = await openToday({ days: () => new Promise((resolve) => { arrive = resolve; }) });
        expect(app.byId('today-title').textContent).toBe(strings.nav.today);
        expect(app.byId('today-status').textContent).toBe(strings.today.loading);
        arrive(day(1));
        await app.settle();
        await app.settle();
        expect(app.byId('today-title').textContent).toBe(strings.today.titleOne);
    });

    it('counts nothing when the days couldn\'t be fetched', async () => {
        const app = await openToday({ days: () => ({ outcome: 'failed', days: null }) });
        expect(app.byId('today-title').textContent).toBe(strings.nav.today);
        expect(app.byId('today-status').textContent).toBe(strings.today.failed);
        expect(app.byId('today-retry').hidden).toBe(false);
    });

    it('says nothing finished only when that is so', async () => {
        const app = await openToday({ days: () => day(0) });
        expect(app.byId('today-title').textContent).toBe(strings.today.titleNone);
    });
});
