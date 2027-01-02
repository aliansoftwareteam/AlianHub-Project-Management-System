const { interpretHandshake, runHandshake, compareVersions, refusalOf, HANDSHAKE_PATH } = require('../agents-app/main/helpers/handshake');
const { errors } = require('../agents-app/locales/en.json');

const handshake = (extra = {}) => ({
    status: true,
    data: { app: 'alianhub', name: 'Acme', version: '15.2.0', tracker: { enabled: true, minVersion: '6.0.0' }, ...extra },
});

describe('the server handshake', () => {
    it('accepts a server that names the agents app', () => {
        expect(interpretHandshake({ body: handshake({ agentsApp: { minAppVersion: '0.1.0' } }) }, '0.1.0')).toEqual({
            outcome: 'ok',
            minAppVersion: '0.1.0',
            workspace: { name: 'Acme', version: '15.2.0' },
        });
    });

    it('calls a server without agentsApp too old', () => {
        expect(interpretHandshake({ body: handshake() }, '0.1.0')).toEqual({ outcome: 'serverTooOld', workspace: { name: 'Acme', version: '15.2.0' } });
    });

    it('says the app is too old when the server needs a newer one', () => {
        const result = interpretHandshake({ body: handshake({ agentsApp: { minAppVersion: '0.3.0' } }) }, '0.2.9');
        expect(result).toMatchObject({ outcome: 'appTooOld', minAppVersion: '0.3.0' });
    });

    describe('what the window says when the app cannot go on', () => {
        const shown = (body, appVersion) => {
            const { key, params } = refusalOf(interpretHandshake({ body }, appVersion));
            return errors[key.replace('errors.', '')].replace(/\{(\w+)\}/g, (match, name) => params[name]);
        };

        it('names the version an old server runs, and guesses no other number', () => {
            const words = shown(handshake({ version: '15.4.0' }), '0.1.0');
            expect(words).toContain('15.4.0');
            expect(words.match(/\d+\.\d+(\.\d+)?/g)).toEqual(['15.4.0']);
        });

        it('names the app version the server asks for', () => {
            expect(shown(handshake({ agentsApp: { minAppVersion: '0.3.0' } }), '0.2.9')).toContain('AlianHub Agents 0.3.0 or newer');
        });

        it('needs no version for an address that is not AlianHub', () => {
            expect(refusalOf({ outcome: 'notAlianHub' })).toEqual({ key: 'errors.notAlianHub', params: { version: '' } });
        });
    });

    it('compares a pre-release by its release number', () => {
        expect(interpretHandshake({ body: handshake({ agentsApp: { minAppVersion: '0.2.0' } }) }, '0.2.0-beta.1').outcome).toBe('ok');
        expect(compareVersions('0.10.0', '0.9.9')).toBe(1);
        expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    });

    it.each([
        ['nothing', null],
        ['another app', { data: { app: 'other' } }],
        ['an error page', 'not json'],
    ])('calls %s not AlianHub', (label, body) => {
        expect(interpretHandshake({ body }, '0.1.0').outcome).toBe('notAlianHub');
    });

    it('asks the right path and tells an unreachable address apart', async () => {
        const fetchImpl = jest.fn().mockResolvedValue({ ok: true, json: async () => handshake({ agentsApp: { minAppVersion: '0.1.0' } }) });
        expect((await runHandshake('http://localhost:4000', '0.1.0', fetchImpl)).outcome).toBe('ok');
        expect(fetchImpl.mock.calls[0][0]).toBe(`http://localhost:4000${HANDSHAKE_PATH}`);

        const offline = jest.fn().mockRejectedValue(new TypeError('fetch failed'));
        expect((await runHandshake('http://localhost:4000', '0.1.0', offline)).outcome).toBe('unreachable');

        const notFound = jest.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
        expect((await runHandshake('http://localhost:4000', '0.1.0', notFound)).outcome).toBe('notAlianHub');
    });

    const answeredAt = (url) => jest.fn().mockResolvedValue({ ok: true, url, json: async () => handshake({ agentsApp: { minAppVersion: '0.1.0' } }) });

    it.each([
        ['the typed one', `https://example.com${HANDSHAKE_PATH}`, 'https://example.com'],
        ['the one with www', `https://www.example.com${HANDSHAKE_PATH}`, 'https://www.example.com'],
        ['the folder AlianHub is in', `https://example.com/hub${HANDSHAKE_PATH}`, 'https://example.com/hub'],
        ['the same one when only a slash was added', `https://example.com${HANDSHAKE_PATH}/`, 'https://example.com'],
        ['the typed one when the answer came from somewhere else on the server', 'https://example.com/hello', 'https://example.com'],
    ])('names the address that answered: %s', async (what, answered, url) => {
        expect(await runHandshake('https://example.com', '0.1.0', answeredAt(answered))).toMatchObject({ outcome: 'ok', url });
    });

    it('refuses an address that leads on to plain http on another computer', async () => {
        expect(await runHandshake('https://example.com', '0.1.0', answeredAt(`http://example.com${HANDSHAKE_PATH}`))).toEqual({ outcome: 'insecure' });
    });
});
