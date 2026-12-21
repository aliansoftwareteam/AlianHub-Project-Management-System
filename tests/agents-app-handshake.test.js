const { interpretHandshake, runHandshake, compareVersions, MIN_SERVER_VERSION, HANDSHAKE_PATH } = require('../agents-app/main/helpers/handshake');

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

    it('calls a server without agentsApp too old, with the AlianHub version it needs', () => {
        const result = interpretHandshake({ body: handshake() }, '0.1.0');
        expect(result).toMatchObject({ outcome: 'serverTooOld', needsServer: MIN_SERVER_VERSION });
    });

    it('says the app is too old when the server needs a newer one', () => {
        const result = interpretHandshake({ body: handshake({ agentsApp: { minAppVersion: '0.3.0' } }) }, '0.2.9');
        expect(result).toMatchObject({ outcome: 'appTooOld', minAppVersion: '0.3.0' });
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
});
