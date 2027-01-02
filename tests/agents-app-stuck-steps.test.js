/* A step that can't be finished says why, and leaves the person a way on. */
const strings = require('../agents-app/locales/en.json');
const { openApp, signedIn } = require('./support/agentsRenderer');

describe('choosing the folder again from the panel that says it is missing', () => {
    const missing = signedIn({ folder: { path: 'D:\\Gone', short: 'Gone', ok: false, reason: 'missing' } });

    it('says why a folder can\'t be used, until there is one that can', async () => {
        const app = await openApp({ state: missing, answers: { chooseFolder: () => ({ ok: false, reason: 'notWritable' }) } });
        app.goTo('agents');
        expect(app.byId('wait-panel').hidden).toBe(false);
        expect(app.byId('wait-title').textContent).toBe(strings.wait.folderTitle);
        await app.press(app.byId('wait-button'));
        expect(app.byId('wait-error').textContent).toBe(strings.folder.notWritable);
        expect(app.byId('wait-error').hidden).toBe(false);

        await app.push(signedIn());
        await app.push(missing);
        expect(app.byId('wait-panel').hidden).toBe(false);
        expect(app.byId('wait-error').hidden).toBe(true);
    });

    it('says nothing when the person picks none', async () => {
        const app = await openApp({ state: missing, answers: { chooseFolder: () => ({ ok: true, canceled: true }) } });
        app.goTo('agents');
        await app.press(app.byId('wait-button'));
        expect(app.byId('wait-error').hidden).toBe(true);
    });
});

describe('adding this computer to AlianHub', () => {
    it('can be cancelled while the app keeps trying', async () => {
        const app = await openApp({ state: signedIn({ phase: 'registering', error: { key: 'errors.registerFailed' } }) });
        expect(app.byId('view-connect').hidden).toBe(false);
        expect(app.document.querySelector('[data-when="registering"]').hidden).toBe(false);
        expect(app.byId('connect-error').textContent).toBe(strings.errors.registerFailed);
        await app.press(app.byId('registering-cancel'));
        expect(app.called('cancelSignIn')).toHaveLength(1);
    });
});
