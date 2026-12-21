/* AlianHub Agents 5.6: a job runs on the person's own Claude sign-in; the app adds no AI key of its own. */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { startJob, jobEnv } = require('../agents-app/main/claude/runner');

const ROOT = 'D:\\Agents\\job-1';
const PASS = 'ahp_test_pass_value_1234567890';
const AI_KEY_NAMES = /^(ANTHROPIC_|CLAUDE_CODE_OAUTH|AWS_BEARER_TOKEN_BEDROCK|AI_API_KEY|OPENAI_)/;
const PERSON_KEY = 'person-own-console-key-for-the-test';

const fakeChild = () => {
    const child = new EventEmitter();
    child.pid = 4242;
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.stdin = new PassThrough();
    return child;
};

const appFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return appFiles(full);
    return /\.(js|html)$/.test(entry.name) ? [full] : [];
});

describe('5.6 the job uses the person\'s own plan', () => {
    it('adds no AI key or Claude token to the job when the person has none', () => {
        const env = jobEnv({ baseEnv: { PATH: 'x', USERPROFILE: 'C:\\Users\\a' }, pass: PASS, root: ROOT });
        expect(Object.keys(env).filter((name) => AI_KEY_NAMES.test(name))).toEqual([]);
    });

    it('leaves a key the person set themselves exactly as it was (3.3: their API key is a sign-in way too)', () => {
        const env = jobEnv({ baseEnv: { PATH: 'x', ANTHROPIC_API_KEY: PERSON_KEY }, pass: PASS, root: ROOT });
        expect(env.ANTHROPIC_API_KEY).toBe(PERSON_KEY);
        expect(Object.keys(env).filter((name) => AI_KEY_NAMES.test(name))).toEqual(['ANTHROPIC_API_KEY']);
    });

    it('starts Claude Code with no key in its arguments or settings', () => {
        const spawnImpl = jest.fn(() => fakeChild());
        startJob({
            bin: 'C:\\claude.exe', cwd: ROOT, mcpUrl: 'http://localhost:4000/mcp?companyId=c1', pass: PASS, prompt: 'Do the task.',
            baseEnv: { PATH: 'x' }, runtime: 'C:\\app\\electron.exe', hookFile: 'C:\\app\\hook.js', spawnImpl, kill: jest.fn(async () => {}),
        });
        const [, args, options] = spawnImpl.mock.calls[0];
        expect(JSON.stringify(args)).not.toMatch(/apiKey|api_key|ANTHROPIC|sk-ant|oauth/i);
        expect(Object.keys(options.env).filter((name) => AI_KEY_NAMES.test(name))).toEqual([]);
    });

    it('never names an AI key anywhere in the app\'s own code', () => {
        const root = path.join(__dirname, '..', 'agents-app');
        const hits = [...appFiles(path.join(root, 'main')), ...appFiles(path.join(root, 'renderer'))]
            .filter((file) => /ANTHROPIC_(API_KEY|AUTH_TOKEN)|CLAUDE_CODE_OAUTH_TOKEN|apiKeyHelper|sk-ant-/.test(fs.readFileSync(file, 'utf8')));
        expect(hits).toEqual([]);
    });
});
