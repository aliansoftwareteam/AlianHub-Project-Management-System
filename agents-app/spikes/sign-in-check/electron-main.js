const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, safeStorage } = require('electron');
const { PASSWORD } = require('../../../e2e/support/fixtures');
const { createSignInStore } = require('../../main/helpers/signInStore');
const { createSecretStore } = require('../../main/helpers/secretStore');
const { createSettings } = require('../../main/helpers/settings');
const { createApi, companyIdsFromToken } = require('../../main/helpers/api');
const { createLog } = require('../../main/helpers/log');
const deepLinks = require('../../main/helpers/deepLink');

const base = process.env.AH_BASE_URL.replace(/\/$/, '');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-agents-signin-'));
app.setPath('userData', userData);

const post = async (urlPath, body, headers = {}) => {
    const res = await fetch(`${base}${urlPath}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) };
};

const filesUnder = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]));

app.whenReady().then(async () => {
    const steps = [];
    const note = (name, ok, detail = '') => { steps.push({ name, ok }); process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}\n`); };
    const secretsSeen = [];
    try {
        const log = createLog({ dir: path.join(userData, 'logs') });
        const settings = createSettings({ file: path.join(userData, 'settings.json') });
        settings.load();
        settings.set({ workspace: base });
        const secrets = createSecretStore({ safeStorage, file: path.join(userData, 'session.bin') });
        const api = createApi({ secrets, workspace: () => settings.get('workspace') });
        const signIns = createSignInStore();

        const owner = await post('/api/v2/auth/login', { email: process.env.AH_OWNER_EMAIL, password: PASSWORD });
        secretsSeen.push(owner.body.accessToken, owner.body.refreshToken, PASSWORD);
        const signIn = async (first) => {
            const { url, challenge, state } = signIns.begin(base);
            const issued = await post('/api/v2/auth/tracker-code', { codeChallenge: challenge }, { authorization: `Bearer ${owner.body.accessToken}` });
            const link = `alianhub-agents://authorize?code=${encodeURIComponent(issued.body.data.code)}&client_id=${owner.body.uid || ''}&state=${encodeURIComponent(state)}`;
            const found = deepLinks.findAgentsLink(['electron.exe', '.', link]);
            if (first) {
                note('sign-in page address carries the PKCE challenge and the agents scheme', url.includes(`code_challenge=${encodeURIComponent(challenge)}`) && url.includes('scheme=alianhub-agents'));
                note('the web page gets a one-time code for this challenge', issued.status === 200 && Boolean(issued.body.data.code));
                note('the return link is recognised', deepLinks.deepLinkKind(found) === 'authorize');
                note('a link with the wrong state is ignored', !signIns.receive({ ...deepLinks.authorizeParams(found), state: 'not-ours' }));
            }
            const taken = signIns.receive(deepLinks.authorizeParams(found));
            const exchanged = await api.exchangeCode(signIns.take());
            secretsSeen.push(secrets.accessToken(), secrets.refreshToken());
            log.info('signed in');
            return taken && exchanged;
        };

        const first = await signIn(true);
        note('the code and verifier are exchanged for a session', first.ok, first.persisted ? 'kept encrypted' : 'not kept');
        const reg = await api.registerComputer({ installId: settings.ensureInstallId(), name: os.hostname(), appVersion: app.getVersion() });
        note('this computer is registered', reg.outcome === 'ok' && Boolean(reg.computer && reg.computer._id));
        settings.set({ computerId: reg.computer && reg.computer._id });
        note('a sign of life is accepted', (await api.sendAlive(settings.get('computerId'), '0.1.0')).outcome === 'ok');

        const ownerHeaders = { authorization: `Bearer ${owner.body.accessToken}`, companyid: companyIdsFromToken(owner.body.accessToken)[0] };
        const removed = await fetch(`${base}/api/v2/agents/computers/${settings.get('computerId')}`, { method: 'DELETE', headers: ownerHeaders });
        note('the owner removes this computer from the web', removed.status === 200);
        const after = await api.sendAlive(settings.get('computerId'), '0.1.0');
        note('the removed computer\'s next call is refused and its sign-in has ended', after.outcome === 'signedOut', after.outcome);
        secrets.clear();

        const second = await signIn(false);
        note('the person can sign in again', second.ok);
        const old = await api.registerComputer({ installId: settings.get('installId'), name: os.hostname(), appVersion: '0.1.0' });
        note('the old install id stays refused', old.outcome === 'removed', old.outcome);
        settings.resetInstallId();
        const fresh = await api.registerComputer({ installId: settings.ensureInstallId(), name: os.hostname(), appVersion: '0.1.0' });
        note('with a new install id this PC joins again as a new computer', fresh.outcome === 'ok' && fresh.computer._id !== reg.computer._id);

        log.info('done');
        const files = filesUnder(userData);
        const wanted = secretsSeen.filter((s) => typeof s === 'string' && s.length >= 8);
        const locked = [];
        const hits = files.filter((file) => {
            let text;
            try { text = fs.readFileSync(file).toString('latin1'); } catch (e) { locked.push(path.relative(userData, file)); return false; }
            return wanted.some((s) => text.includes(s)) || /ahp_[0-9a-f]{20}|eyJ[A-Za-z0-9_-]{10,}\.eyJ/.test(text);
        });
        if (locked.length) process.stdout.write(`Not readable while Electron runs (its own GPU cache): ${locked.join(', ')}\n`);
        note(`no token or password in the app's ${files.length} files (${files.map((f) => path.relative(userData, f)).join(', ')})`, hits.length === 0, hits.map((f) => path.relative(userData, f)).join(', '));
    } catch (error) {
        note('the check ran to the end', false, error.message);
    }
    process.stdout.write(`${steps.filter((s) => s.ok).length} of ${steps.length} passed\n`);
    const ok = steps.every((s) => s.ok);
    app.on('quit', () => fs.rmSync(userData, { recursive: true, force: true }));
    app.exit(ok ? 0 : 1);
});
