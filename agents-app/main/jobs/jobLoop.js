const nodeFs = require('fs');
const path = require('path');
const strings = require('../../locales/en.json');
const { OUTCOME, toMs } = require('../claude/parser');

const POLL_MS = 60 * 1000;
const REST_RETRY_MS = 30 * 60 * 1000;
const SIGNED_OUT_RETRY_MS = 5 * 60 * 1000;
const KICK_MS = 1000;
const PHASE = Object.freeze({ OFF: 'off', NOT_READY: 'notReady', IDLE: 'idle', WORKING: 'working', RESTING: 'resting' });
const KEEP_FOR_RETRY = new Set(['failed', 'signedOut']);

const idOf = (run) => String((run && (run._id || run.id)) || '');

const promptFor = (run) => {
  const lines = [
    `You are the AlianHub agent "${run.agentName || 'Agent'}", working on this person's computer.`,
    run.taskId
      ? `Your job is the AlianHub task${run.task && run.task.name ? ` "${run.task.name}"` : ''} with id ${run.taskId}${run.projectId ? ` in the project with id ${run.projectId}` : ''}. Read it first with your AlianHub tools, then do what it asks.`
      : 'Do the job below.',
    'Work only with the files in the current folder.',
    'Do not post your result as a comment yourself: your final answer is posted on the task for you. End with that answer in plain words.',
  ];
  if (typeof run.note === 'string' && run.note.trim()) lines.push('', `The message that started this job: ${run.note.trim()}`);
  return lines.join('\n');
};

const RESUME_PROMPT = 'The work was interrupted. Carry on with the same job where you left off, without doing again what is already done, then give the final answer in plain words.';

/*
 * Takes this PC's jobs one at a time. Driven by live notes (`notice`) and by a poll every minute.
 * `ready()` answers { ok, bin } for Claude on this PC; `startJob` is claude/runner's.
 */
const createJobLoop = ({
  api, computerId, ready, startJob, store, rootFolder,
  model = null, mcpUrlFallback = () => null, words = strings.jobs,
  fs = nodeFs, timers = { setInterval, clearInterval, setTimeout, clearTimeout }, now = Date.now,
  log = () => {}, onBusy = () => {}, onChange = () => {},
  pollMs = POLL_MS, restRetryMs = REST_RETRY_MS, signedOutRetryMs = SIGNED_OUT_RETRY_MS,
}) => {
  let poll = null;
  let halted = true;
  let busy = false;
  let checking = false;
  let checkAgain = false;
  let current = null;
  let status = { phase: PHASE.OFF, runId: null, restingUntil: null, restReason: null, step: null };

  const setStatus = (patch) => {
    status = { ...status, ...patch };
    try { onChange({ ...status }); } catch {}
  };

  const setBusy = (value) => {
    busy = value;
    try { onBusy(value); } catch {}
  };

  const kick = () => {
    if (!halted) timers.setTimeout(() => { check().catch((error) => log(`job check failed: ${error.message}`)); }, KICK_MS);
  };

  /* A finished job's report waits on disk until the server has it, so a lost answer never means a second run. */
  const deliver = async (cid) => {
    const saved = store.get();
    if (!saved || !saved.finished) return true;
    const sent = await api.reportState(saved.runId, cid, saved.finished);
    if (KEEP_FOR_RETRY.has(sent.outcome)) {
      log(`the job's end was not delivered (${sent.outcome}); it is tried again`);
      return false;
    }
    store.clear();
    return true;
  };

  const finish = async (runId, cid, finished) => {
    store.set({ runId, finished });
    await deliver(cid);
  };

  const rest = async (runId, cid, { reason, until, sessionId }) => {
    store.set({ runId, restingUntil: until, restReason: reason, ...(sessionId ? { sessionId } : {}) });
    setStatus({ phase: PHASE.RESTING, runId, restingUntil: until, restReason: reason, step: null });
    await api.reportState(runId, cid, { state: 'resting', reason, resumeAt: reason === 'plan_limit' ? until : undefined });
  };

  const settle = async (runId, cid, end) => {
    if (end.outcome === OUTCOME.DONE && String(end.text || '').trim()) return finish(runId, cid, { state: 'done', result: String(end.text).trim() });
    if (end.outcome === OUTCOME.DONE) return finish(runId, cid, { state: 'failed', reason: words.noResult });
    if (end.outcome === OUTCOME.LIMIT) return rest(runId, cid, { reason: 'plan_limit', until: toMs(end.resetsAt) || now() + restRetryMs, sessionId: end.sessionId });
    if (end.outcome === OUTCOME.SIGNED_OUT) return rest(runId, cid, { reason: 'signed_out', until: now() + signedOutRetryMs, sessionId: end.sessionId });
    if (end.outcome === OUTCOME.PLAN) return finish(runId, cid, { state: 'failed', reason: words.failedPlan });
    const neverStarted = end.noResult && !end.sessionId;
    return finish(runId, cid, { state: 'failed', reason: neverStarted ? words.failedStart : words.failedClaude });
  };

  const prepareFolder = (runId) => {
    const folder = path.join(rootFolder(), runId.replace(/[^\w-]/g, '_'));
    fs.mkdirSync(folder, { recursive: true });
    return fs.realpathSync.native ? fs.realpathSync.native(folder) : fs.realpathSync(folder);
  };

  const runOne = async (run, cid, bin) => {
    const runId = idOf(run);
    let kickAfter = true;
    setBusy(true);
    try {
      const taken = await api.takeRun(runId, cid);
      if (taken.outcome !== 'ok') {
        log(`job ${runId} not taken (${taken.outcome})`);
        if (KEEP_FOR_RETRY.has(taken.outcome)) kickAfter = false;
        return;
      }
      const saved = store.get();
      const resume = saved && saved.runId === runId ? saved.sessionId || null : null;
      let folder;
      try {
        folder = prepareFolder(runId);
      } catch (error) {
        log(`the job folder could not be made: ${error.message}`);
        await finish(runId, cid, { state: 'failed', reason: words.failedFolder });
        return;
      }
      store.set({ runId, sessionId: resume, folder, restingUntil: null, restReason: null, finished: null });

      const passes = await api.getPasses(runId, cid);
      const mcpUrl = passes.mcpUrl || mcpUrlFallback();
      if (passes.outcome !== 'ok' || !passes.lead || !passes.lead.token || !mcpUrl) {
        log(`no pass for job ${runId} (${passes.outcome})`);
        kickAfter = false;
        return;
      }
      await api.reportState(runId, cid, { state: 'working' });
      setStatus({ phase: PHASE.WORKING, runId, restingUntil: null, restReason: null, step: null });

      let job;
      try {
        job = startJob({
          bin, cwd: folder, root: folder, mcpUrl, pass: passes.lead.token, model, resume,
          prompt: resume ? RESUME_PROMPT : promptFor(run),
          log,
          onEvent: (event) => {
            if (event.type === 'session' && event.sessionId) store.set({ sessionId: event.sessionId });
            if (event.type === 'step') setStatus({ step: event });
          },
        });
      } catch (error) {
        log(`Claude could not be started: ${error.message}`);
        await finish(runId, cid, { state: 'failed', reason: words.failedStart });
        return;
      }
      current = { runId, job, stopReason: null };
      const end = await job.done;
      const { stopReason } = current;
      current = null;
      if (stopReason === 'person') {
        store.clear();
        return;
      }
      if (stopReason === 'halt') return;
      await settle(runId, cid, end);
    } finally {
      current = null;
      setBusy(false);
      if (status.phase === PHASE.WORKING) setStatus({ phase: halted ? PHASE.OFF : PHASE.IDLE, runId: null, step: null });
      if (kickAfter) kick();
    }
  };

  const restingUntilOf = (run) => {
    const saved = store.get();
    if (saved && saved.runId === idOf(run) && saved.restingUntil) return saved.restingUntil;
    return toMs(run.resumeAt);
  };

  const check = async () => {
    if (halted) return;
    if (busy || checking) {
      checkAgain = true;
      return;
    }
    checking = true;
    checkAgain = false;
    let pick = null;
    let bin = null;
    let cid = null;
    try {
      cid = computerId();
      if (!cid) return;
      if (!(await deliver(cid))) return;
      const claude = await ready();
      if (!claude || !claude.ok) {
        setStatus({ phase: PHASE.NOT_READY, runId: null, step: null });
        return;
      }
      bin = claude.bin;
      const list = await api.waitingRuns(cid);
      if (list.outcome !== 'ok') return;
      const own = list.runs.filter((run) => String(run.computerId || '') === cid && run.status === 'running');
      const queued = list.runs.filter((run) => run.status === 'queued' && !run.computerId);
      const saved = store.get();
      if (saved && !own.some((run) => idOf(run) === saved.runId)) store.clear();
      const resting = own.find((run) => {
        const until = restingUntilOf(run);
        return until && now() < until;
      });
      if (resting) {
        const kept = store.get();
        const restReason = (kept && kept.runId === idOf(resting) && kept.restReason) || resting.waitReason || 'plan_limit';
        setStatus({ phase: PHASE.RESTING, runId: idOf(resting), restingUntil: restingUntilOf(resting), restReason, step: null });
        return;
      }
      pick = own[0] || queued[0] || null;
      if (!pick) setStatus({ phase: PHASE.IDLE, runId: null, restingUntil: null, restReason: null, step: null });
    } finally {
      checking = false;
    }
    if (pick) await runOne(pick, cid, bin);
    if (checkAgain && !halted) await check();
  };

  const start = () => {
    if (!halted) return Promise.resolve();
    halted = false;
    setStatus({ phase: PHASE.IDLE });
    poll = timers.setInterval(() => { check().catch((error) => log(`job check failed: ${error.message}`)); }, pollMs);
    return check().catch((error) => log(`job check failed: ${error.message}`));
  };

  /* Signing out or a removed PC: the job stops, its folder and its record stay for the next sign-in. */
  const halt = async () => {
    halted = true;
    if (poll) timers.clearInterval(poll);
    poll = null;
    setStatus({ phase: PHASE.OFF, runId: null, step: null });
    if (current) {
      current.stopReason = 'halt';
      await current.job.stop();
    }
  };

  const notice = async (kind, payload = {}) => {
    if (kind === 'run.waiting') return check();
    if (kind !== 'run.stop') return undefined;
    const runId = String(payload.runId || (payload.run && idOf(payload.run)) || '');
    if (!runId) return undefined;
    if (current && current.runId === runId) {
      current.stopReason = 'person';
      await current.job.stop();
      return undefined;
    }
    const saved = store.get();
    if (saved && saved.runId === runId) store.clear();
    return undefined;
  };

  return { start, halt, check, notice, status: () => ({ ...status }), busy: () => busy };
};

module.exports = { PHASE, POLL_MS, RESUME_PROMPT, promptFor, idOf, createJobLoop };
