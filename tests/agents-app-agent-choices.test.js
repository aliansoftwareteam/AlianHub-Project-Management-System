/* What an agent may do: an answer from AlianHub belongs to the agent it was asked for, and choices wait while the last ones are saved. */
const strings = require('../agents-app/locales/en.json');
const { openApp, signedIn } = require('./support/agentsRenderer');

const ANNA = '6f00000000000000000000a1';
const BELLA = '6f00000000000000000000a2';
const NAMES = { [ANNA]: 'Anna', [BELLA]: 'Bella' };
const state = signedIn({ agents: { phase: 'ok', list: Object.entries(NAMES).map(([id, name]) => ({ _id: id, name, role: 'helper', on: true, mine: true, mayEdit: true, skills: [] })) } });

const choicesOf = (id, comment, rest = comment) => ({ agentName: NAMES[id], kinds: [{ kind: 'comment', choice: comment }, { kind: 'draft', choice: rest }, { kind: 'tasks', choice: rest }] });

const opened = async (answers = {}) => {
    const app = await openApp({ state, answers: { choices: (id) => ({ outcome: 'ok', choices: choicesOf(id, id === ANNA ? 'self' : 'never') }), ...answers } });
    app.goTo('agents');
    await app.press(app.byId('agents-grid').querySelectorAll('button').find((button) => button.textContent === strings.agents.mayDo));
    const radios = () => app.byId('choices-rows').querySelectorAll('input');
    return {
        ...app,
        radios,
        chosen: () => radios().filter((radio) => radio.checked).map((radio) => radio.getAttribute('value')),
        choose: async (kind, value) => {
            radios().find((radio) => radio.getAttribute('name') === `kind-${kind}` && radio.getAttribute('value') === value).dispatchEvent({ type: 'change' });
            await app.settle();
        },
        open: (name) => app.press(app.byId('agent-tabs').querySelectorAll('button').find((tab) => tab.textContent.endsWith(name))),
        shown: () => app.byId('agent-name').textContent,
        said: () => (app.byId('choices-message').hidden ? '' : app.byId('choices-message').textContent),
    };
};

describe('what an agent may do', () => {
    it.each([['ask about everything', 'askAboutEverything', (app) => app.press(app.byId('choices-ask-all'))], ['save', 'saveChoices', async (app) => { await app.choose('comment', 'ask'); app.submit('choices-form'); await app.settle(); }]])(
        'keeps another agent\'s page as it is when an answer comes late (%s)',
        async (name, call, act) => {
            let arrive;
            const app = await opened({ [call]: () => new Promise((resolve) => { arrive = resolve; }) });
            expect([app.shown(), app.chosen()]).toEqual(['Anna', ['self', 'self', 'self']]);
            await act(app);
            await app.open('Bella');
            arrive({ outcome: 'ok', choices: choicesOf(ANNA, 'ask') });
            await app.settle();
            expect([app.shown(), app.chosen(), app.said()]).toEqual(['Bella', ['never', 'never', 'never'], '']);
            expect(app.byId('choices-save').disabled).toBe(false);
        },
    );

    it('takes no new choice until the last ones are saved, so none is lost', async () => {
        let arrive;
        const app = await opened({ saveChoices: () => new Promise((resolve) => { arrive = resolve; }) });
        await app.choose('comment', 'ask');
        app.submit('choices-form');
        app.submit('choices-form');
        await app.settle();
        expect(app.called('saveChoices')).toEqual([[ANNA, { comment: 'ask' }]]);
        expect(app.radios().every((radio) => radio.disabled)).toBe(true);
        expect([app.byId('choices-save').disabled, app.byId('choices-ask-all').disabled]).toEqual([true, true]);
        arrive({ outcome: 'ok', choices: choicesOf(ANNA, 'ask', 'self') });
        await app.settle();
        expect(app.chosen()).toEqual(['ask', 'self', 'self']);
        expect(app.said()).toBe(strings.choices.saved);
        expect(app.radios().some((radio) => radio.disabled)).toBe(false);
    });

    it.each([['after', ''], ['before', strings.choices.saveFailed]])('shows choices that were not saved again, and says so, when that agent is opened again %s the answer', async (when, said) => {
        let arrive;
        const app = await opened({ saveChoices: () => new Promise((resolve) => { arrive = resolve; }) });
        await app.choose('comment', 'ask');
        app.submit('choices-form');
        await app.open('Bella');
        if (when === 'before') await app.open('Anna');
        arrive({ outcome: 'failed' });
        await app.settle();
        expect(app.said()).toBe(said);
        if (when === 'after') await app.open('Anna');
        expect(app.chosen()).toEqual(['ask', 'self', 'self']);
        expect(app.said()).toBe(strings.choices.saveFailed);
        app.submit('choices-form');
        await app.settle();
        expect(app.called('saveChoices')).toEqual([[ANNA, { comment: 'ask' }], [ANNA, { comment: 'ask' }]]);
    });

    it('counts what it does by itself and what it asks in plain words', async () => {
        const app = await opened({ choices: (id) => ({ outcome: 'ok', choices: choicesOf(id, 'self', 'ask') }) });
        const summary = () => app.byId('agent-summary').textContent;
        expect(summary()).toBe('I do 1 thing by myself and ask you about 2 things.');
        await app.choose('comment', 'ask');
        expect(summary()).toBe('I do nothing by myself and ask you about 3 things.');
        await app.choose('draft', 'self');
        await app.choose('tasks', 'self');
        expect(summary()).toBe('I do 2 things by myself and ask you about 1 thing.');
    });
});
