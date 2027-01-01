const crypto = require('crypto');
const { createSignInStore, signInPageUrl, TTL_MS } = require('../agents-app/main/helpers/signInStore');
const { normaliseWorkspaceAddress } = require('../agents-app/main/helpers/workspaceAddress');
const deepLinks = require('../agents-app/main/helpers/deepLink');

const LOCAL = 'http://localhost:4000';
const ACME = 'https://acme.alianhub.com';

const makeStore = () => {
    let clock = 1_000_000;
    const store = createSignInStore({ now: () => clock });
    return { store, advance: (ms) => { clock += ms; } };
};

describe('the workspace address', () => {
    it.each([
        ['localhost:4000', LOCAL],
        ['http://localhost:4000/', LOCAL],
        ['http://127.0.0.1:4000', 'http://127.0.0.1:4000'],
        ['acme', ACME],
        ['https://example.com/team/', 'https://example.com/team'],
        ['example.com', 'https://example.com'],
    ])('accepts %s as %s', (input, url) => {
        expect(normaliseWorkspaceAddress(input)).toEqual({ ok: true, url });
    });

    it.each([
        ['', 'empty'],
        ['http://example.com', 'insecure'],
        ['http://192.168.1.10:4000', 'insecure'],
        ['ftp://example.com', 'invalid'],
        ['https://user:pw@example.com', 'invalid'],
    ])('refuses %j (%s)', (input, reason) => {
        expect(normaliseWorkspaceAddress(input)).toEqual({ ok: false, reason });
    });
});

describe('the browser sign-in', () => {
    it('opens the workspace sign-in page with a challenge and asks for the agents link back', () => {
        const { store } = makeStore();
        const { state, challenge, url } = store.begin('localhost:4000');
        expect(url).toBe(signInPageUrl(LOCAL, { challenge, state }));
        expect(url).toBe(`${LOCAL}/#/oauth2?code_challenge=${challenge}&state=${state}&scheme=alianhub-agents`);
    });

    it('hands over the code with the verifier that matches the challenge, once', () => {
        const { store } = makeStore();
        const { state, challenge } = store.begin(LOCAL);
        expect(store.receive({ code: 'c1', userId: 'u1', state, workspace: LOCAL })).toBe(true);
        const taken = store.take();
        expect(taken).toMatchObject({ code: 'c1', userId: 'u1', workspace: LOCAL });
        expect(crypto.createHash('sha256').update(taken.verifier).digest('base64url')).toBe(challenge);
        expect(store.take()).toBeNull();
    });

    it.each([
        ['a wrong state', (state) => ({ code: 'c', state: `${state}x` })],
        ['no state', () => ({ code: 'c' })],
        ['no code', (state) => ({ state })],
        ['another workspace', (state) => ({ code: 'c', state, workspace: ACME })],
        ['a non-address workspace', (state) => ({ code: 'c', state, workspace: 'javascript:alert(1)' })],
    ])('ignores a link with %s', (label, link) => {
        const { store } = makeStore();
        const { state } = store.begin(LOCAL);
        expect(store.receive(link(state))).toBe(false);
        expect(store.take()).toBeNull();
    });

    it('ignores every link when no sign-in was started', () => {
        const { store } = makeStore();
        expect(store.receive({ code: 'c', state: 'guess' })).toBe(false);
    });

    it('takes one link per sign-in', () => {
        const { store } = makeStore();
        const { state } = store.begin(LOCAL);
        expect(store.receive({ code: 'c1', state })).toBe(true);
        expect(store.receive({ code: 'c2', state })).toBe(false);
        expect(store.take().code).toBe('c1');
    });

    it('forgets a sign-in after ten minutes', () => {
        const { store, advance } = makeStore();
        const { state } = store.begin(LOCAL);
        advance(TTL_MS);
        expect(store.receive({ code: 'c', state })).toBe(false);
    });

    it('forgets an arrived code nobody took in time', () => {
        const { store, advance } = makeStore();
        const { state } = store.begin(LOCAL);
        store.receive({ code: 'c', state });
        advance(TTL_MS);
        expect(store.take()).toBeNull();
    });

    it('drops the sign-in on cancel', () => {
        const { store } = makeStore();
        const { state } = store.begin(LOCAL);
        store.cancel();
        expect(store.receive({ code: 'c', state })).toBe(false);
    });

    it('refuses to start a sign-in to a plain-http server elsewhere', () => {
        const { store } = makeStore();
        expect(() => store.begin('http://example.com')).toThrow();
    });
});

describe('alianhub-agents links', () => {
    const link = 'alianhub-agents://authorize?client_id=u1&code=abc&state=s1&workspace=http%3A%2F%2Flocalhost%3A4000';

    it('finds the link among the arguments Windows starts a second copy with', () => {
        expect(deepLinks.findAgentsLink(['C:\\app.exe', '--flag', link])).toBe(link);
        expect(deepLinks.findAgentsLink(['C:\\app.exe', 'alianhub-tracker://authorize?code=x'])).toBeNull();
        expect(deepLinks.findAgentsLink(undefined)).toBeNull();
    });

    it('reads the sign-in return', () => {
        expect(deepLinks.deepLinkKind(link)).toBe('authorize');
        expect(deepLinks.authorizeParams(link)).toEqual({ code: 'abc', userId: 'u1', state: 's1', workspace: LOCAL });
    });

    it('knows no other kind of link', () => {
        expect(deepLinks.deepLinkKind('alianhub-agents://connect?url=x')).toBeNull();
        expect(deepLinks.deepLinkKind('myapp://authorize?code=x')).toBeNull();
        expect(deepLinks.deepLinkKind(null)).toBeNull();
    });
});
