/* AlianHub Agents: local records go after 30 days or at sign-out, and the support file carries no client text and no passes. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRecords } = require('../agents-app/main/helpers/records');
const { createLog } = require('../agents-app/main/helpers/log');
const { buildSupportFile } = require('../agents-app/main/helpers/support');

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 21, 12).getTime();
const PASS = 'ahp_live_pass_ABCDEF0123456789';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhbm5hIn0.c2lnbmF0dXJlLXBhcnQ';
const CLIENT_WORDS = ['Northwind Traders', 'coupon code SPRING25', 'Sam Gardner'];

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-records-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const age = (file, days) => {
    const when = new Date(NOW - days * DAY);
    fs.utimesSync(file, when, when);
};

describe('local records', () => {
    it('keeps a job record without task text and deletes logs and records older than 30 days', () => {
        const records = createRecords({ logsDir: path.join(dir, 'logs'), jobsDir: path.join(dir, 'jobs'), now: () => NOW });
        records.write('r-old', { state: 'done', made: [], changed: [] });
        records.write('r-new', { state: 'stopped', made: ['a.txt'], changed: [] });
        fs.mkdirSync(path.join(dir, 'logs'));
        fs.writeFileSync(path.join(dir, 'logs', 'main.log.1'), 'old');
        fs.writeFileSync(path.join(dir, 'logs', 'main.log'), 'new');
        age(path.join(dir, 'jobs', 'r-old.json'), 31);
        age(path.join(dir, 'logs', 'main.log.1'), 40);
        expect(records.prune()).toBe(2);
        expect(fs.readdirSync(path.join(dir, 'jobs'))).toEqual(['r-new.json']);
        expect(fs.readdirSync(path.join(dir, 'logs'))).toEqual(['main.log']);
        expect(records.list()).toEqual([expect.objectContaining({ runId: 'r-new', state: 'stopped', made: ['a.txt'] })]);
    });

    it('empties the records folders when the person ticks "Delete this PC\'s records"', () => {
        const records = createRecords({ logsDir: path.join(dir, 'logs'), jobsDir: path.join(dir, 'jobs'), now: () => NOW });
        records.write('r1', { state: 'done' });
        createLog({ dir: path.join(dir, 'logs') }).info('started');
        records.deleteAll();
        expect(fs.readdirSync(path.join(dir, 'logs'))).toEqual([]);
        expect(fs.readdirSync(path.join(dir, 'jobs'))).toEqual([]);
    });
});

describe('the support file', () => {
    const make = () => {
        const logs = path.join(dir, 'logs');
        const log = createLog({ dir: logs });
        log.info('started 0.1.0');
        log.info(`job: "Read the brief for ${CLIENT_WORDS[0]}" with ${PASS}`);
        log.warn(`refresh failed: Bearer ${JWT}`);
        log.info(`folder C:\\Users\\anna\\Documents\\${CLIENT_WORDS[0]}\\offer.docx opened`);
        log.info(`task 'Send ${CLIENT_WORDS[1]} to ${CLIENT_WORDS[2]}' noted`);
        log.info('server https://acme.alianhub.com/api/v2/agents/runs/1/state?token=abc answered 500');
        const folder = path.join(dir, CLIENT_WORDS[0]);
        fs.mkdirSync(folder);
        fs.writeFileSync(path.join(folder, 'offer.txt'), `Dear ${CLIENT_WORDS[2]}, your ${CLIENT_WORDS[1]}`);
        return buildSupportFile({
            appVersion: '0.1.0',
            now: new Date(NOW),
            versions: { electron: '45.8.2', chrome: '140', node: '22' },
            state: { phase: 'connected', claude: { phase: 'ready', version: '2.1.0' }, jobs: { phase: 'idle' }, agents: { list: [{ name: CLIENT_WORDS[2] }] } },
            settings: { workspace: 'https://acme.alianhub.com', folder, startWithWindows: true, installId: 'install-id-secret-value' },
            folderCheck: { ok: true, reason: null, cloud: null },
            jobs: [{ runId: 'r1', state: 'done', made: [`${CLIENT_WORDS[0]}.txt`] }, { runId: 'r2', state: 'stopped' }],
            logFile: log.file,
        });
    };

    it('has the versions, settings and log', () => {
        const text = make();
        expect(text).toMatch(/App: 0\.1\.0/);
        expect(text).toMatch(/Claude: 2\.1\.0 \(ready\)/);
        expect(text).toMatch(/AlianHub: acme\.alianhub\.com/);
        expect(text).toMatch(/Folder: chosen, ready/);
        expect(text).toMatch(/done: 1/);
        expect(text).toMatch(/started 0\.1\.0/);
    });

    it('carries no client words, file names, paths, passes or sign-in shapes', () => {
        const text = make();
        CLIENT_WORDS.forEach((words) => expect(text).not.toContain(words));
        expect(text).not.toMatch(/ahp_/);
        expect(text).not.toMatch(/eyJ[\w-]+\.[\w-]+\.[\w-]+/);
        expect(text).not.toContain('install-id-secret-value');
        expect(text).not.toContain('offer');
        expect(text).not.toContain('token=abc');
        expect(text).not.toMatch(/[A-Za-z]:\\Users/);
    });
});
