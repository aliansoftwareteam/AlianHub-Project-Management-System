const nodeFs = require('fs');
const path = require('path');
const strings = require('../../locales/en.json');
const { OUTCOME, KIND, toMs } = require('../claude/parser');
const { fenceRootFor, within } = require('../helpers/folder');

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

const realPath = (fs, dir) => (fs.realpathSync.native ? fs.realpathSync.native(dir) : fs.realpathSync(dir));

/* A write is named before it runs, and the fence may refuse it, so only files that are there count as made or changed. */
const onDisk = (fs, root, files = {}) => {
  const there = (list) => (list || []).filter((rel) => !root || fs.existsSync(path.join(root, rel)));
  return { made: there(files.made), changed: there(files.changed) };
};

/* Which files a job made or changed, judged when Claude names a write: a file already there is changed. */
const createFileTracker = ({ fs, root, saved = {} }) => {
  const made = new Set(saved.made || []);
  const changed = new Set(saved.changed || []);
  const helpers = new Map();
  const note = (event) => {
    if (event.type !== 'step') return false;
    if (event.kind === KIND.HELPER_STARTS) helpers.set(String(event.helper || 'helper'), event.text || '');
    if (event.kind === KIND.HELPER_DONE) helpers.delete(String(event.agent || 'helper'));
    if (event.kind !== KIND.WRITING || !event.file) return false;
    const full = path.resolve(root, String(event.file));
    if (!within(root, full)) return false;
    const rel = path.relative(root, full);
    if (made.has(rel) || changed.has(rel)) return false;
    (fs.existsSync(full) ? changed : made).add(rel);
    return true;
  };
  const files = () => ({ made: [...made], changed: [...changed] });
  const present = () => onDisk(fs, root, files());
  const unfinished = () => [...helpers.entries()].map(([helper, text]) => ({ kind: 'helper', helper, text }));
  return { note, files, present, unfinished };
};

const RESUME_PROMPT = 'The work was interrupted. Carry on with the same job where you left off, without doing again what is already done, then give the final answer in plain words.';

/*
 * Takes this PC's jobs one at a time. Driven by live notes (`notice`) and by a poll every minute.
 * `ready()` answers { ok, bin } for Claude on this PC; `startJob` is claude/runner's.
 */
const createJobLoop = ({
  api, computerId, ready, startJob, store, rootFolder,
  checkFolder = () => ({ ok: true }), records = null, paused: startPaused = false, onPaused = () => {},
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
  let running = null;
  let paused = Boolean(startPaused);
  let status = { phase: PHASE.OFF, runId: null, agentName: null, restingUntil: null, restReason: null, step: null, paused, lastStop: null };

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

  const finish = async (runId, cid, finished, files = {}) => {
    if (records) records.write(runId, { state: finished.state, made: files.made || [], changed: files.changed || [] });
    store.set({ runId, finished });
    await deliver(cid);
  };

  const rest = async (runId, cid, { reason, until = null, sessionId }) => {
    store.set({ runId, restingUntil: until, restReason: reason, ...(sessionId ? { sessionId } : {}) });
    setStatus({ phase: PHASE.RESTING, runId, restingUntil: until, restReason: reason, step: null });
    await api.reportState(runId, cid, { state: 'resting', reason, resumeAt: reason === 'plan_limit' ? until : undefined });
  };

  /* What the person sees after a stop, and the job's local record: files stay where they are. */
  const stopped = (runId, by, { files = {}, unfinished = [], answered = false, agentName = null } = {}) => {
    const made = files.made || [];
    const changed = files.changed || [];
    const notDone = [...unfinished, ...(answered ? [] : [{ kind: 'answer' }])];
    if (records) records.write(runId, { state: 'stopped', by, made, changed });
    setStatus({ lastStop: { runId, by, agentName, made, changed, notDone, at: now() } });
  };

  const settle = async (runId, cid, end, files) => {
    if (end.outcome === OUTCOME.DONE && String(end.text || '').trim()) return finish(runId, cid, { state: 'done', result: String(end.text).trim() }, files);
    if (end.outcome === OUTCOME.DONE) return finish(runId, cid, { state: 'failed', reason: words.noResult }, files);
    if (end.outcome === OUTCOME.LIMIT) return rest(runId, cid, { reason: 'plan_limit', until: toMs(end.resetsAt) || now() + restRetryMs, sessionId: end.sessionId });
    if (end.outcome === OUTCOME.SIGNED_OUT) return rest(runId, cid, { reason: 'signed_out', until: now() + signedOutRetryMs, sessionId: end.sessionId });
    if (end.outcome === OUTCOME.PLAN) return finish(runId, cid, { state: 'failed', reason: words.failedPlan }, files);
    const neverStarted = end.noResult && !end.sessionId;
    return finish(runId, cid, { state: 'failed', reason: neverStarted ? words.failedStart : words.failedClaude }, files);
  };

  /* The fence holds the chosen folder, or the team's folder inside it; each job works in its own folder in there. */
  const prepareFolder = (run) => {
    fs.mkdirSync(rootFolder(), { recursive: true });
    const chosen = realPath(fs, rootFolder());
    const fence = fenceRootFor(chosen, run.teamFolder);
    if (!fence.ok) throw new Error('the team folder is not inside the chosen folder');
    fs.mkdirSync(fence.root, { recursive: true });
    const root = realPath(fs, fence.root);
    const folder = path.join(root, idOf(run).replace(/[^\w-]/g, '_'));
    fs.mkdirSync(folder, { recursive: true });
    return { folder: realPath(fs, folder), root, copiesRoot: chosen };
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
      const mine = saved && saved.runId === runId ? saved : null;
      const resume = mine ? mine.sessionId || null : null;
      let place;
      try {
        place = prepareFolder(run);
      } catch (error) {
        log(`the job folder could not be made: ${error.message}`);
        await finish(runId, cid, { state: 'failed', reason: words.failedFolder });
        return;
      }
      const { folder } = place;
      const tracker = createFileTracker({ fs, root: place.root, saved: (mine && mine.files) || {} });
      store.set({ runId, sessionId: resume, folder, restingUntil: null, restReason: null, finished: null, files: tracker.files() });

      const passes = await api.getPasses(runId, cid);
      const mcpUrl = passes.mcpUrl || mcpUrlFallback();
      if (passes.outcome !== 'ok' || !passes.lead || !passes.lead.token || !mcpUrl) {
        log(`no pass for job ${runId} (${passes.outcome})`);
        kickAfter = false;
        return;
      }
      await api.reportState(runId, cid, { state: 'working' });
      setStatus({ phase: PHASE.WORKING, runId, agentName: run.agentName || null, restingUntil: null, restReason: null, step: null });

      let job;
      try {
        job = startJob({
          bin, cwd: folder, root: place.root, copiesRoot: place.copiesRoot, mcpUrl, pass: passes.lead.token, model, resume,
          prompt: resume ? RESUME_PROMPT : promptFor(run),
          log,
          onEvent: (event) => {
            if (event.type === 'session' && event.sessionId) store.set({ sessionId: event.sessionId });
            if (tracker.note(event)) store.set({ files: tracker.files() });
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
      const summary = { files: tracker.present(), unfinished: tracker.unfinished(), agentName: run.agentName || null };
      if (stopReason === 'person') {
        store.clear();
        stopped(runId, 'alianhub', summary);
        return;
      }
      if (stopReason === 'here') {
        kickAfter = !paused;
        await endHere(runId, cid, summary);
        return;
      }
      if (stopReason === 'pause') {
        kickAfter = false;
        await rest(runId, cid, { reason: 'paused', sessionId: end.sessionId || (store.get() || {}).sessionId });
        return;
      }
      if (stopReason === 'halt') return;
      await settle(runId, cid, end, summary.files);
    } finally {
      current = null;
      setBusy(false);
      if (status.phase === PHASE.WORKING) setStatus({ phase: halted ? PHASE.OFF : PHASE.IDLE, runId: null, agentName: null, step: null });
      if (kickAfter) kick();
    }
  };

  /* Stop from this window: the same stop as in AlianHub. If AlianHub can't be reached, the end waits on disk as failed. */
  const endHere = async (runId, cid, summary) => {
    const sent = await api.stopRun(runId);
    if (sent.outcome === 'ok' || sent.outcome === 'taken' || sent.outcome === 'gone') store.clear();
    else await finish(runId, cid, { state: 'failed', reason: words.stoppedByYou }, summary.files);
    stopped(runId, 'you', summary);
    setStatus({ phase: paused ? PHASE.RESTING : PHASE.IDLE, runId: null, agentName: null, restingUntil: null, restReason: paused ? 'paused' : null, step: null });
  };

  /* A job's folder sits directly in the fence's root, which the saved file paths are relative to. */
  const savedFiles = (saved) => (saved ? onDisk(fs, saved.folder ? path.dirname(saved.folder) : null, saved.files) : {});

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
      if (paused) {
        const kept = store.get();
        setStatus({ phase: PHASE.RESTING, runId: kept && !kept.finished ? kept.runId : null, restingUntil: null, restReason: 'paused', step: null });
        return;
      }
      const place = checkFolder(rootFolder());
      if (!place.ok) {
        setStatus({ phase: PHASE.RESTING, runId: null, restingUntil: null, restReason: 'folder_missing', step: null });
        return;
      }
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
        setStatus({ phase: PHASE.RESTING, runId: idOf(resting), agentName: resting.agentName || null, restingUntil: restingUntilOf(resting), restReason, step: null });
        return;
      }
      pick = own[0] || queued[0] || null;
      if (!pick) setStatus({ phase: PHASE.IDLE, runId: null, restingUntil: null, restReason: null, step: null });
    } finally {
      checking = false;
    }
    if (pick) {
      running = runOne(pick, cid, bin);
      await running;
      running = null;
    }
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

  /* Pause everyone: every Claude program of the job ends now; the conversation id stays for Carry on. */
  const pause = async () => {
    paused = true;
    try { onPaused(true); } catch {}
    setStatus({ paused: true });
    if (current) {
      current.stopReason = 'pause';
      await current.job.stop();
      if (running) await running;
    }
    setStatus({ phase: halted ? PHASE.OFF : PHASE.RESTING, restingUntil: null, restReason: 'paused', step: null });
  };

  /* Carry on: the kept job is taken again and resumed in the same conversation. */
  const carryOn = async () => {
    paused = false;
    try { onPaused(false); } catch {}
    setStatus({ paused: false, phase: halted ? PHASE.OFF : PHASE.IDLE, restReason: null });
    return check();
  };

  /* Stop the job working or resting here. Files stay; the person is told what was made and what didn't happen. */
  const stop = async () => {
    if (current) {
      current.stopReason = 'here';
      await current.job.stop();
      if (running) await running;
      return true;
    }
    const saved = store.get();
    const runId = (saved && saved.runId) || status.runId;
    if (!runId) return false;
    const cid = computerId();
    await endHere(runId, cid, { files: savedFiles(saved), unfinished: [], agentName: status.agentName });
    if (!paused) kick();
    return true;
  };

  const forgetStop = () => setStatus({ lastStop: null });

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
    if (saved && saved.runId === runId) {
      store.clear();
      stopped(runId, 'alianhub', { files: savedFiles(saved), agentName: status.agentName });
      if (status.runId === runId) setStatus({ phase: paused ? PHASE.RESTING : PHASE.IDLE, runId: null, agentName: null, restingUntil: null, restReason: paused ? 'paused' : null });
    }
    return undefined;
  };

  return { start, halt, check, notice, pause, carryOn, stop, forgetStop, paused: () => paused, status: () => ({ ...status }), busy: () => busy };
};

module.exports = { PHASE, POLL_MS, RESUME_PROMPT, promptFor, idOf, createFileTracker, createJobLoop };
