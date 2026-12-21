const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSettings, DEFAULTS } = require('../agents-app/main/helpers/settings');
const { createSecretStore } = require('../agents-app/main/helpers/secretStore');
const { redact, createLog } = require('../agents-app/main/helpers/log');

const REFRESH = 'refresh-value-0123456789';
const ACCESS = 'access-value-9876543210';

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-app-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/* Stands in for Electron's safeStorage: reversible, and never the plain text on disk. */
const fakeSafeStorage = (available = true) => ({
    isEncryptionAvailable: () => available,
    encryptString: (text) => Buffer.from(Buffer.from(text, 'utf8').map((byte) => byte ^ 0x5a)),
    decryptString: (buffer) => Buffer.from(buffer.map((byte) => byte ^ 0x5a)).toString('utf8'),
});

describe('settings', () => {
    it('starts with Start with Windows on and no workspace', () => {
        const settings = createSettings({ file: path.join(dir, 'settings.json') });
        expect(settings.load()).toEqual(DEFAULTS);
        expect(DEFAULTS.startWithWindows).toBe(true);
    });

    it('keeps what was set across a restart', () => {
        const file = path.join(dir, 'settings.json');
        createSettings({ file }).set({ startWithWindows: false, workspace: 'http://localhost:4000' });
        const again = createSettings({ file });
        again.load();
        expect(again.get('startWithWindows')).toBe(false);
        expect(again.get('workspace')).toBe('http://localhost:4000');
        expect(fs.existsSync(`${file}.tmp`)).toBe(false);
    });

    it('survives a damaged file', () => {
        const file = path.join(dir, 'settings.json');
        fs.writeFileSync(file, '{not json');
        expect(createSettings({ file }).load()).toEqual(DEFAULTS);
    });

    it('makes one random install id, keeps it, and makes a new one after a removal', () => {
        const file = path.join(dir, 'settings.json');
        const settings = createSettings({ file });
        settings.load();
        const first = settings.ensureInstallId();
        expect(first).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
        expect(settings.ensureInstallId()).toBe(first);

        const again = createSettings({ file });
        again.load();
        expect(again.ensureInstallId()).toBe(first);

        again.set({ computerId: 'pc-1' });
        const next = again.resetInstallId();
        expect(next).not.toBe(first);
        expect(next).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
        expect(again.get('computerId')).toBeNull();
    });
});

describe('the sign-in on disk', () => {
    it('writes only the encrypted refresh token, and keeps the access token in memory', () => {
        const file = path.join(dir, 'session.bin');
        const secrets = createSecretStore({ safeStorage: fakeSafeStorage(), file });
        expect(secrets.setSession({ accessToken: ACCESS, refreshToken: REFRESH, userId: 'u1' })).toEqual({ persisted: true });
        const raw = fs.readFileSync(file).toString('latin1');
        expect(raw).not.toContain(REFRESH);
        expect(raw).not.toContain(ACCESS);

        const restarted = createSecretStore({ safeStorage: fakeSafeStorage(), file });
        expect(restarted.restore()).toEqual({ userId: 'u1' });
        expect(restarted.refreshToken()).toBe(REFRESH);
        expect(restarted.accessToken()).toBeNull();
    });

    it('refuses to write anything when Windows cannot encrypt it', () => {
        const file = path.join(dir, 'session.bin');
        const secrets = createSecretStore({ safeStorage: fakeSafeStorage(false), file });
        expect(secrets.setSession({ accessToken: ACCESS, refreshToken: REFRESH })).toEqual({ persisted: false });
        expect(fs.existsSync(file)).toBe(false);
        expect(secrets.refreshToken()).toBe(REFRESH);
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('deletes the stored sign-in on sign-out', () => {
        const file = path.join(dir, 'session.bin');
        const secrets = createSecretStore({ safeStorage: fakeSafeStorage(), file });
        secrets.setSession({ accessToken: ACCESS, refreshToken: REFRESH });
        secrets.clear();
        expect(fs.existsSync(file)).toBe(false);
        expect(secrets.accessToken()).toBeNull();
        expect(secrets.refreshToken()).toBeNull();
        expect(() => secrets.clear()).not.toThrow();
    });

    it('drops a file it cannot decrypt', () => {
        const file = path.join(dir, 'session.bin');
        fs.writeFileSync(file, 'garbage');
        const secrets = createSecretStore({ safeStorage: fakeSafeStorage(), file });
        expect(secrets.restore()).toBeNull();
        expect(fs.existsSync(file)).toBe(false);
    });
});

describe('the log', () => {
    it('never writes a token, code or verifier', () => {
        const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJ1aWQiOiJ1MSJ9.c2lnbmF0dXJlLXZhbHVl';
        const text = redact(`got ${jwt} and code=abc123&state=xyz and ahp_0123abcd and ${'a'.repeat(48)}`);
        expect(text).not.toContain(jwt);
        expect(text).not.toContain('abc123');
        expect(text).not.toContain('xyz');
        expect(text).not.toContain('ahp_0123abcd');
        expect(text).not.toContain('a'.repeat(48));
    });

    it('writes lines to main.log', () => {
        const log = createLog({ dir: path.join(dir, 'logs'), now: () => new Date('2026-12-21T10:00:00Z') });
        log.info('started 0.1.0');
        expect(fs.readFileSync(log.file, 'utf8')).toBe('2026-12-21T10:00:00.000Z INFO started 0.1.0\n');
    });
});
