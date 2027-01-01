/* AlianHub Agents F10.2: a free helper answers in its own short conversation, with only its own pass. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const strings = require('../agents-app/locales/en.json');
const { createApi } = require('../agents-app/main/helpers/api');
const { createFreeTalk, promptFor, KEEP_MS } = require('../agents-app/main/jobs/freeTalk');
const { createTalkEnds } = require('../agents-app/main/jobs/talkEnds');
const { createTalk } = require('../agents-app/main/jobs/talk');

const PC = '6f00000000000000000000c1';
const FREE_ID = '6f00000000000000000000d3';
const OTHER_ID = '6f00000000000000000000d4';
const ROOT = 'C:\\Agents';

const fakeFs = () => ({ mkdirSync: jest.fn(), realpathSync: Object.assign((dir) => dir, { native: (dir) => dir }) });

let runs = 0;
const fakeApi = ({ start = null } = {}) => ({
  startTalk: jest.fn(async (agentId) => {
    if (start) return start;
    runs += 1;
    return { outcome: 'ok', run: { _id: `run-${runs}`, agentId, agentName: 'Checker', trigger: 'talk' }, agent: { _id: agentId, name: 'Checker', description: 'Checks texts.' } };
  }),
  getPasses: jest.fn(async () => ({ outcome: 'ok', lead: { agentId: FREE_ID, role: 'lead', token: 'pass-for-checker' }, passes: [], mcpUrl: 'https://hub.example/mcp?companyId=c1' })),
  postTalk: jest.fn(async () => ({ outcome: 'ok' })),
  reportState: jest.fn(async () => ({ outcome: 'ok' })),
});

const fakeStart = (ends = [{ outcome: 'done', text: 'I check texts.', sessionId: 'session-1' }]) => {
  const queue = ends.slice();
  return jest.fn((options) => {
    let release;
    const done = new Promise((resolve) => { release = resolve; });
    const end = queue.shift() || ends[ends.length - 1];
    if (!end.wait) setImmediate(() => { options.onEvent({ type: 'session', sessionId: end.sessionId }); release(end); });
    return { done, stop: jest.fn(async () => { release(end.onStop || { outcome: 'failed' }); }), release: () => release(end) };
  });
};

const make = (over = {}) => {
  const api = over.api || fakeApi();
  const startJob = over.startJob || fakeStart();
  let clock = 1000;
  const free = createFreeTalk({
    api, startJob, computerId: () => PC, ready: async () => ({ ok: true, bin: 'claude.exe' }), rootFolder: () => ROOT,
    fs: fakeFs(), now: () => clock, ...over.options,
  });
  return { api, startJob, free, tick: (ms) => { clock += ms; } };
};

beforeEach(() => { runs = 0; });

describe('the free helper\'s own conversation', () => {
  it('starts a talk, runs Claude as that helper with its pass alone, keeps the turns and ends the talk as done', async () => {
    const { api, startJob, free } = make();
    const out = await free.ask({ agentId: FREE_ID, text: 'What do you do?' });
    expect(out).toEqual({ outcome: 'answered', text: 'I check texts.', name: 'Checker' });
    expect(api.startTalk).toHaveBeenCalledWith(FREE_ID, PC, 'What do you do?');
    expect(api.getPasses).toHaveBeenCalledWith('run-1', PC);
    const options = startJob.mock.calls[0][0];
    expect(options).toMatchObject({ bin: 'claude.exe', cwd: ROOT, root: ROOT, copiesRoot: ROOT, pass: 'pass-for-checker', resume: null, mcpUrl: 'https://hub.example/mcp?companyId=c1' });
    expect(options.agents).toBeNull();
    expect(options.helperPasses).toEqual({});
    expect(options.prompt).toBe(promptFor({ name: 'Checker', description: 'Checks texts.' }, 'What do you do?'));
    expect(options.prompt).toMatch(/You are the AlianHub agent "Checker".*\n.*Checks texts\./);
    expect(JSON.stringify(options.prompt)).not.toContain('pass-for-checker');
    expect(api.postTalk.mock.calls).toEqual([
      ['run-1', { from: 'person', agentId: FREE_ID, text: 'What do you do?', computerId: PC }],
      ['run-1', { from: 'agent', agentId: FREE_ID, text: 'I check texts.', computerId: PC }],
    ]);
    expect(api.reportState).toHaveBeenCalledWith('run-1', PC, { state: 'done', result: 'I check texts.' });
  });

  it('gives the helper its own description, role and skills as instructions, and none when AlianHub sends none', async () => {
    const about = { description: 'Checks texts.', role: { name: 'Proofreader', playbook: 'Read twice.' }, skills: [{ name: 'Spelling', description: '', instructions: 'Use British spelling.' }], cut: false };
    const api = fakeApi();
    api.getPasses.mockResolvedValueOnce({ outcome: 'ok', lead: { agentId: FREE_ID, role: 'lead', token: 'pass-for-checker', about }, passes: [], mcpUrl: 'https://hub.example/mcp?companyId=c1' });
    const { startJob, free } = make({ api });
    await free.ask({ agentId: FREE_ID, text: 'What do you do?' });
    const { instructions } = startJob.mock.calls[0][0];
    expect(instructions).toContain('Your role: Proofreader.');
    expect(instructions).toContain('Read twice.');
    expect(instructions).toContain('Use British spelling.');
    expect(instructions).not.toContain('pass-for-checker');
    const plain = make();
    await plain.free.ask({ agentId: FREE_ID, text: 'Hi' });
    expect(plain.startJob.mock.calls[0][0].instructions).toBe('');
  });

  it('carries a follow-up within a few minutes on in the same conversation, and starts afresh after that', async () => {
    const { startJob, free, tick } = make({ startJob: fakeStart([{ outcome: 'done', text: 'One.', sessionId: 'session-1' }, { outcome: 'done', text: 'Two.', sessionId: 'session-1' }, { outcome: 'done', text: 'Three.', sessionId: 'session-2' }]) });
    await free.ask({ agentId: FREE_ID, text: 'Hello' });
    tick(KEEP_MS - 1);
    await free.ask({ agentId: FREE_ID, text: 'And then?' });
    expect(startJob.mock.calls[1][0]).toMatchObject({ resume: 'session-1', prompt: 'And then?' });
    tick(KEEP_MS + 1);
    await free.ask({ agentId: FREE_ID, text: 'Again' });
    expect(startJob.mock.calls[2][0].resume).toBeNull();
    expect(startJob.mock.calls[2][0].prompt).toMatch(/The person says: Again$/);
  });

  it('talks with one helper at a time', async () => {
    const onBusy = jest.fn();
    const { free, startJob } = make({ startJob: fakeStart([{ outcome: 'done', text: 'Late.', sessionId: 's', wait: true }]), options: { onBusy } });
    const first = free.ask({ agentId: FREE_ID, text: 'Hello' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(await free.ask({ agentId: OTHER_ID, text: 'Hi' })).toEqual({ outcome: 'oneAtATime', agentId: FREE_ID });
    expect(onBusy.mock.calls).toEqual([[true]]);
    startJob.mock.results[0].value.release();
    expect((await first).outcome).toBe('answered');
    expect(onBusy.mock.calls).toEqual([[true], [false]]);
  });

  it('does not run while the helper is busy in a job, or switched off here', async () => {
    const busy = make({ api: fakeApi({ start: { outcome: 'taken', code: 'agent_busy', run: null } }) });
    expect(await busy.free.ask({ agentId: FREE_ID, text: 'Hello' })).toEqual({ outcome: 'helperBusy' });
    expect(busy.startJob).not.toHaveBeenCalled();
    const off = make({ api: fakeApi({ start: { outcome: 'refused', code: 'agent_off', run: null } }) });
    expect((await off.free.ask({ agentId: FREE_ID, text: 'Hello' })).outcome).toBe('off');
  });

  it('ends the talk as failed when there is no answer or no pass, and never leaves it open', async () => {
    const limit = make({ startJob: fakeStart([{ outcome: 'limit', text: '', sessionId: 's' }]) });
    expect((await limit.free.ask({ agentId: FREE_ID, text: 'Hello' })).outcome).toBe('limit');
    expect(limit.api.reportState).toHaveBeenCalledWith('run-1', PC, expect.objectContaining({ state: 'failed' }));
    const api = fakeApi();
    api.getPasses.mockResolvedValue({ outcome: 'failed', lead: null });
    const noPass = make({ api });
    expect((await noPass.free.ask({ agentId: FREE_ID, text: 'Hello' })).outcome).toBe('failed');
    expect(noPass.startJob).not.toHaveBeenCalled();
    expect(api.reportState).toHaveBeenCalledWith('run-2', PC, expect.objectContaining({ state: 'failed' }));
  });

  it('stops the talk when asked, and ends it in AlianHub', async () => {
    const { free, api } = make({ startJob: fakeStart([{ outcome: 'done', text: 'Late.', sessionId: 's', wait: true }]) });
    const asked = free.ask({ agentId: FREE_ID, text: 'Hello' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(await free.stop()).toBe(true);
    expect((await asked).outcome).toBe('stopped');
    expect(api.reportState).toHaveBeenCalledWith('run-1', PC, expect.objectContaining({ state: 'failed' }));
  });

  it.each([['Claude is looked for', 'ready'], ['the talk is being opened', 'startTalk'], ['its pass is on its way', 'getPasses']])('starts no program when it is stopped while %s', async (when, call) => {
    const api = { ...fakeApi(), ready: jest.fn(async () => ({ ok: true, bin: 'claude.exe' })) };
    const answer = api[call].getMockImplementation();
    let letGo;
    api[call].mockImplementationOnce(async (...args) => {
      await new Promise((resolve) => { letGo = resolve; });
      return answer(...args);
    });
    const { free, startJob } = make({ api, options: { ready: () => api.ready() } });
    const asked = free.ask({ agentId: FREE_ID, text: 'Hello' });
    await new Promise((resolve) => setImmediate(resolve));
    const stopping = free.stop();
    letGo();
    expect((await asked).outcome).toBe('stopped');
    expect(await stopping).toBe(true);
    expect(startJob).not.toHaveBeenCalled();
    expect(api.reportState.mock.calls).toEqual(call === 'ready' ? [] : [['run-1', PC, { state: 'failed', reason: 'The talk ended without an answer.' }]]);
  });

  it('keeps an answer that had come just before the talk was stopped', async () => {
    const answer = { outcome: 'done', text: 'I check texts.', sessionId: 's' };
    const { free, api } = make({ startJob: fakeStart([{ wait: true, onStop: answer }]) });
    const asked = free.ask({ agentId: FREE_ID, text: 'Hello' });
    await new Promise((resolve) => setImmediate(resolve));
    await free.stop();
    expect(await asked).toMatchObject({ outcome: 'answered', text: 'I check texts.' });
    expect(api.reportState).toHaveBeenCalledWith('run-1', PC, { state: 'done', result: 'I check texts.' });
  });
});

describe('the end of a talk', () => {
  const NO_ANSWER = { state: 'failed', reason: 'The talk ended without an answer.' };
  const DONE = { state: 'done', result: 'I check texts.' };
  let dir;
  let file;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-talk-'));
    file = path.join(dir, 'talk-ends.json');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const startApp = (over = {}) => make({ ...over, options: { ends: createTalkEnds({ file }), ...over.options } });

  it('is kept on this PC while AlianHub can\'t be reached, and sent after a restart', async () => {
    const api = fakeApi();
    api.reportState.mockResolvedValue({ outcome: 'failed' });
    expect((await startApp({ api }).free.ask({ agentId: FREE_ID, text: 'What do you do?' })).outcome).toBe('answered');
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual([{ runId: 'run-1', cid: PC, body: DONE }]);

    const next = startApp();
    await next.free.deliver();
    expect(next.api.reportState.mock.calls).toEqual([['run-1', PC, DONE]]);
    expect(fs.existsSync(file)).toBe(false);
    await next.free.deliver();
    expect(next.api.reportState).toHaveBeenCalledTimes(1);
  });

  it('is sent before a new talk begins, so the agent is free for it', async () => {
    const { free, api } = startApp();
    api.reportState.mockResolvedValueOnce({ outcome: 'failed' });
    await free.ask({ agentId: FREE_ID, text: 'Hello' });
    await free.ask({ agentId: FREE_ID, text: 'And then?' });
    expect(api.reportState.mock.calls.map(([runId]) => runId)).toEqual(['run-1', 'run-1', 'run-2']);
    expect(api.reportState.mock.invocationCallOrder[1]).toBeLessThan(api.startTalk.mock.invocationCallOrder[1]);
  });

  it('comes at the next start for a talk that was open when the app closed, and no pass is on disk', async () => {
    const { free } = startApp({ startJob: fakeStart([{ wait: true }]) });
    free.ask({ agentId: FREE_ID, text: 'Hello' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(fs.readFileSync(file, 'utf8')).not.toContain('pass-for-checker');

    const next = startApp();
    await next.free.deliver();
    expect(next.api.reportState.mock.calls).toEqual([['run-1', PC, NO_ANSWER]]);
  });

  it('is not sent for the talk that is still under way', async () => {
    const { free, api } = startApp({ startJob: fakeStart([{ wait: true }]) });
    free.ask({ agentId: FREE_ID, text: 'Hello' });
    await new Promise((resolve) => setImmediate(resolve));
    await free.deliver();
    expect(api.reportState).not.toHaveBeenCalled();
  });

  it.each(['taken', 'gone', 'refused', 'removed'])('is settled when AlianHub answers that the talk is not open there any more (%s)', async (outcome) => {
    const { free, api } = startApp();
    api.reportState.mockResolvedValueOnce({ outcome });
    await free.ask({ agentId: FREE_ID, text: 'Hello' });
    expect(fs.existsSync(file)).toBe(false);
  });

  it('is waited for by a stop', async () => {
    const { free, api } = startApp({ startJob: fakeStart([{ wait: true }]) });
    let letGo;
    api.reportState.mockImplementationOnce(() => new Promise((resolve) => { letGo = () => resolve({ outcome: 'ok' }); }));
    free.ask({ agentId: FREE_ID, text: 'Hello' });
    await new Promise((resolve) => setImmediate(resolve));
    let settled = false;
    const stopping = free.stop().then(() => { settled = true; });
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);
    letGo();
    await stopping;
  });

  it('keeps none of the words when the person has this PC\'s records deleted, and is still sent', async () => {
    const { free, api } = startApp();
    api.reportState.mockResolvedValueOnce({ outcome: 'failed' });
    await free.ask({ agentId: FREE_ID, text: 'Hello' });
    free.forget({ words: true });
    expect(fs.readFileSync(file, 'utf8')).not.toContain('I check texts.');
    await free.deliver();
    expect(api.reportState).toHaveBeenLastCalledWith('run-1', PC, NO_ANSWER);
  });
});

describe('the talk panel with a free helper', () => {
  const noJob = () => ({ status: () => ({ runId: null, team: null }), say: jest.fn(() => false), runningId: () => null, paused: () => false, steps: () => ({ steps: [] }) });

  it('shows the helper\'s answer as that helper instead of "not in this job"', async () => {
    const freeTalk = { ask: jest.fn(async () => ({ outcome: 'answered', text: 'I check texts.', name: 'Checker' })) };
    const talk = createTalk({ jobs: noJob(), api: { postTalk: jest.fn() }, freeTalk });
    const out = await talk.send({ to: FREE_ID, text: 'What do you do?', name: 'Checker' });
    expect(out).toEqual({ outcome: 'asking' });
    expect(talk.snapshot().asking).toEqual({ agentId: FREE_ID, name: 'Checker', key: `agent:${FREE_ID}` });
    await talk.freeSettled();
    expect(freeTalk.ask).toHaveBeenCalledWith({ agentId: FREE_ID, text: 'What do you do?' });
    const snap = talk.snapshot();
    expect(snap.asking).toBeNull();
    expect(snap.entries.map((e) => [e.from, e.agentName || (e.to && e.to.name), e.text])).toEqual([
      ['person', 'Checker', 'What do you do?'],
      ['agent', 'Checker', 'I check texts.'],
    ]);
  });

  it('says in plain words when the helper is busy, and lets one talk run at a time', async () => {
    let answer;
    const freeTalk = { ask: jest.fn(() => new Promise((resolve) => { answer = resolve; })) };
    const talk = createTalk({ jobs: noJob(), api: { postTalk: jest.fn() }, freeTalk });
    await talk.send({ to: FREE_ID, text: 'Hello', name: 'Checker' });
    expect(await talk.send({ to: OTHER_ID, text: 'Hi', name: 'Scout' })).toEqual({ outcome: 'oneAtATime' });
    expect(talk.snapshot().entries.pop().text).toBe(strings.talk.app.freeOneAtATime.replace('{name}', 'Checker'));
    answer({ outcome: 'helperBusy', name: 'Checker' });
    await talk.freeSettled();
    expect(talk.snapshot().entries.pop().text).toBe('Checker is working on a job right now. Ask the lead to pass it on.');
  });

  it('keeps "not in this job" only when the app has no free talk', async () => {
    const talk = createTalk({ jobs: noJob(), api: { postTalk: jest.fn() } });
    expect((await talk.send({ to: FREE_ID, text: 'Hello', name: 'Checker' })).outcome).toBe('notYet');
  });
});

describe('the talk route', () => {
  it('posts the words and this PC to /api/v2/agents/:agentId/talks and reads the run back', async () => {
    const LOCAL = 'http://localhost:4000';
    const jwt = `${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify({ aud: PC })).toString('base64url')}.sig`;
    const secrets = { accessToken: () => jwt, refreshToken: () => 'r', userId: () => 'u1', setSession: () => ({}) };
    const calls = [];
    const fetchImpl = jest.fn(async (url, init) => {
      calls.push({ url, init });
      return { status: 200, json: async () => ({ status: true, data: { run: { _id: 'run-1', trigger: 'talk' }, agent: { _id: FREE_ID, name: 'Checker' } } }) };
    });
    const api = createApi({ fetchImpl, secrets, workspace: () => LOCAL });
    const out = await api.startTalk(FREE_ID, PC, 'Hello');
    expect(out).toMatchObject({ outcome: 'ok', run: { _id: 'run-1' }, agent: { name: 'Checker' } });
    expect(calls[0].url).toBe(`${LOCAL}/api/v2/agents/${FREE_ID}/talks`);
    expect(JSON.parse(calls[0].init.body)).toEqual({ computerId: PC, text: 'Hello' });
  });

  it('the panel words are plain', () => {
    const words = JSON.stringify(strings.talk.app) + strings.talk.freeWaiting;
    expect(words).not.toMatch(/\b(token|CLI|MCP|API|run)\b/);
  });
});
