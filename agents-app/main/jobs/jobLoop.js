const nodeFs = require('fs');
const path = require('path');
const strings = require('../../locales/en.json');
const { OUTCOME, KIND, toMs } = require('../claude/parser');
const { fenceRootFor, within } = require('../helpers/folder');
const { planTeam, teamJobOptions, leadLines, rosterOf, clampAtOnce } = require('../claude/team');
const { lessonLines } = require('../claude/instructions');
const { heldWords } = require('../../renderer/waitView');

const POLL_MS = 60 * 1000;
const REST_RETRY_MS = 30 * 60 * 1000;
const SIGNED_OUT_RETRY_MS = 5 * 60 * 1000;
const OFFLINE_RETRY_MS = 60 * 1000;
const WAKE_DELAY_MS = 5000;
const STEPS_KEPT = 5000;
const KICK_MS = 1000;
const PHASE = Object.freeze({ OFF: 'off', NOT_READY: 'notReady', IDLE: 'idle', WORKING: 'working', RESTING: 'resting' });
const KEEP_FOR_RETRY = new Set(['failed', 'signedOut']);
const BUSY_CODES = new Set(['team_busy', 'agent_busy']);
const STOPS = new Set(['here', 'person']);

const idOf = (run) => String((run && (run._id || run.id)) || '');

const PLAIN_TALK = 'Talk to the person like a helpful colleague: plain words, and short unless they ask for more. Never mention tool names, ids or folders unless they ask.';
const SMALL_TALK = 'If the message is small talk or a question about you, such as "Hi" or "What can you do?", answer it yourself in a few lines.';
const SMALL_TALK_TEAM = 'If the message is small talk or a question about you or your team, such as "Hi" or "What can your team do?", answer it yourself in a few lines, without giving your helpers any part.';
const FILES_HERE = 'Work only with the files in the current folder.';
const NO_FILES = 'You may not open or change files on this computer. If the job needs files, say so in your answer.';

/* `earlier` is the talk before the message that gave this job, oldest first, one line per turn (talk.memoryFor). */
const promptFor = (run, team = null, atOnce = 3, earlier = [], { filesOff = false } = {}) => {
  const note = typeof run.note === 'string' ? run.note.trim() : '';
  const lines = [
    `You are the AlianHub agent "${run.agentName || 'Agent'}", working on this person's computer.`,
    run.taskId
      ? `Your job is the AlianHub task${run.task && run.task.name ? ` "${run.task.name}"` : ''} with id ${run.taskId}${run.projectId ? ` in the project with id ${run.projectId}` : ''}. Read it first with your AlianHub tools, then do what it asks.`
      : 'Do the job below.',
    filesOff ? NO_FILES : FILES_HERE,
    PLAIN_TALK,
    'Do not post your result as a comment yourself: your final message is posted on the task for you, word for word. Make it the answer in plain words. If you made or changed files, say which ones and what is in them, in a line or two. Leave out everything else: nothing before the answer about the task or the change, such as "The task asks…" or "Here is the answer", no account of the steps you took, and nothing after it, such as "Posting".',
  ];
  if (!run.taskId && note) lines.push(team && team.helpers && team.helpers.length ? SMALL_TALK_TEAM : SMALL_TALK);
  if (team) lines.push('', ...leadLines(team, atOnce));
  const lessons = lessonLines(run.lessons);
  if (lessons.length) lines.push('', ...lessons);
  const turns = (Array.isArray(earlier) ? earlier : []).filter((line) => typeof line === 'string' && line.trim());
  if (turns.length) lines.push('', 'Earlier in this conversation with the person, oldest first. Use it to understand the message below:', ...turns);
  if (note) lines.push('', `The message that started this job: ${note}`);
  const change = run.change && typeof run.change.words === 'string' && run.change.words.trim() ? run.change : null;
  if (change) {
    lines.push('', 'You did this job before and asked the person for a yes.');
    if (typeof change.was === 'string' && change.was.trim()) lines.push(`What you asked: ${change.was.trim()}`);
    lines.push(`They answered "Change it". Their words: ${change.words.trim()}`, 'Do the job again so that it follows their words, and ask again where you need a yes. The earlier version can no longer be approved.');
  }
  return lines.join('\n');
};

/* The take answers the lessons as they are now, so one deleted since the job was listed is left out. */
const lessonsFrom = (takenRun, run) => (takenRun && Array.isArray(takenRun.lessons) ? { ...run, lessons: takenRun.lessons } : run);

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
  recordings = null, mcpUrlFallback = () => null, words = strings.jobs, helpersAtOnce = () => 3, isOnline = async () => true, memoryFor = () => [],
  fs = nodeFs, timers = { setInterval, clearInterval, setTimeout, clearTimeout }, now = Date.now,
  log = () => {}, onBusy = () => {}, onChange = () => {}, onStep = () => {}, onLine = null,
  pollMs = POLL_MS, restRetryMs = REST_RETRY_MS, signedOutRetryMs = SIGNED_OUT_RETRY_MS, offlineRetryMs = OFFLINE_RETRY_MS, wakeDelayMs = WAKE_DELAY_MS,
}) => {
  let poll = null;
  let halted = true;

  const earlierTalk = (run, teamView) => {
    try {
      const turns = memoryFor(run, teamView);
      return Array.isArray(turns) ? turns : [];
    } catch (error) {
      log(`the earlier talk could not be read: ${error.message}`);
      return [];
    }
  };
  let checking = false;
  let checkAgain = false;
  let checkNo = 0;
  let stopping = false;
  let current = null;
  let running = null;
  let paused = Boolean(startPaused);
  let wakeTimer = null;
  let journal = { runId: null, team: null, steps: [], startedAt: null, lastStepAt: null };
  let status = { phase: PHASE.OFF, runId: null, agentName: null, restingUntil: null, restReason: null, step: null, paused, lastStop: null, team: null, waiting: [], trouble: null, wokeAt: null, lastEnd: null };

  const setStatus = (patch) => {
    status = { ...status, ...patch };
    try { onChange({ ...status }); } catch {}
  };

  const setBusy = (value) => {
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

  /* The person had this computer's records deleted. The answer goes with them, and the job still ends in AlianHub. */
  const forgetAnswer = () => {
    const saved = store.get();
    if (saved && saved.finished && saved.finished.result) store.set({ finished: { state: 'failed', reason: words.answerDeleted } });
  };

  const record = (runId, state, files = {}, agentName = null) => {
    if (!recordings || journal.runId !== runId) return;
    recordings.save(runId, {
      team: journal.team, steps: journal.steps, startedAt: journal.startedAt, state, folder: journal.folder || null, root: journal.root || null,
      made: files.made || [], changed: files.changed || [], agentName: agentName || journal.agentName || null,
    });
  };

  const finish = async (runId, cid, finished, files = {}) => {
    if (records) records.write(runId, { state: finished.state, made: files.made || [], changed: files.changed || [] });
    record(runId, finished.state, files);
    setStatus({ lastEnd: { runId, state: finished.state, reason: finished.state === 'failed' ? finished.reason : null, at: now() } });
    store.set({ runId, finished });
    await deliver(cid);
  };

  /* A rest with a time ends by itself then: the kept conversation is resumed without anyone pressing a button. */
  const wakeAt = (until) => {
    if (wakeTimer) timers.clearTimeout(wakeTimer);
    wakeTimer = null;
    if (!until || halted) return;
    wakeTimer = timers.setTimeout(() => {
      wakeTimer = null;
      check().catch((error) => log(`job check failed: ${error.message}`));
    }, Math.max(0, until - now()) + KICK_MS);
  };

  const rest = async (runId, cid, { reason, until = null, sessionId }) => {
    store.set({ runId, restingUntil: until, restReason: reason, ...(sessionId ? { sessionId } : {}) });
    setStatus({ phase: PHASE.RESTING, runId, restingUntil: until, restReason: reason, step: null });
    wakeAt(until);
    await api.reportState(runId, cid, { state: 'resting', reason, resumeAt: reason === 'plan_limit' ? until : undefined });
  };

  const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* Every reported step, stamped and kept for "See it from the start"; the screen gets each one at once. */
  const noteStep = (event) => {
    const step = { ...event, at: now() };
    journal.steps.push(step);
    if (journal.steps.length > STEPS_KEPT) journal.steps.splice(0, journal.steps.length - STEPS_KEPT);
    journal.lastStepAt = step.at;
    try { onStep(step, journal.runId); } catch (error) { log(`a step handler failed: ${error.message}`); }
  };

  /* What the person sees after a stop, and the job's local record: files stay where they are. */
  const stopped = (runId, by, { files = {}, unfinished = [], answered = false, agentName = null } = {}) => {
    const made = files.made || [];
    const changed = files.changed || [];
    const notDone = [...unfinished, ...(answered ? [] : [{ kind: 'answer' }])];
    if (records) records.write(runId, { state: 'stopped', by, made, changed });
    record(runId, 'stopped', { made, changed }, agentName);
    setStatus({ lastStop: { runId, by, agentName, made, changed, notDone, at: now() } });
  };

  const settle = async (runId, cid, end, files) => {
    if (end.outcome === OUTCOME.DONE && String(end.text || '').trim()) return finish(runId, cid, { state: 'done', result: String(end.text).trim() }, files);
    if (end.outcome === OUTCOME.DONE) return finish(runId, cid, { state: 'failed', reason: words.noResult }, files);
    if (end.outcome === OUTCOME.LIMIT) return rest(runId, cid, { reason: 'plan_limit', until: toMs(end.resetsAt) || now() + restRetryMs, sessionId: end.sessionId });
    if (end.outcome === OUTCOME.SIGNED_OUT) return rest(runId, cid, { reason: 'claude_signed_out', until: now() + signedOutRetryMs, sessionId: end.sessionId });
    if (end.outcome === OUTCOME.OFFLINE) return rest(runId, cid, { reason: 'offline', until: now() + offlineRetryMs, sessionId: end.sessionId });
    if (end.outcome === OUTCOME.PLAN) return finish(runId, cid, { state: 'failed', reason: words.failedPlan }, files);
    const neverStarted = end.noResult && !end.sessionId;
    return finish(runId, cid, { state: 'failed', reason: neverStarted ? words.failedStart : words.failedClaude }, files);
  };

  /* A link or a junction may lead out of the folder it is in, so what counts is where the nearest folder that is already there really is. */
  const makeInside = (root, dir) => {
    let there = dir;
    while (!fs.existsSync(there)) there = path.dirname(there);
    if (!within(root, realPath(fs, there))) throw new Error('the folder leads out of the chosen folder');
    fs.mkdirSync(dir, { recursive: true });
    return realPath(fs, dir);
  };

  /* The fence holds the chosen folder, or the team's folder inside it; each job works in its own folder in there. */
  const prepareFolder = (run) => {
    fs.mkdirSync(rootFolder(), { recursive: true });
    const chosen = realPath(fs, rootFolder());
    const fence = fenceRootFor(chosen, run.teamFolder);
    if (!fence.ok) throw new Error('the team folder is not inside the chosen folder');
    const root = makeInside(chosen, fence.root);
    return { folder: makeInside(root, path.join(root, idOf(run).replace(/[^\w-]/g, '_'))), root, copiesRoot: chosen };
  };

  /* A stop wins over a pause or a sleep. A program that hasn't started has nothing to end: runOne sees the reason and doesn't start it. */
  const endCurrent = async (reason) => {
    if (!STOPS.has(current.stopReason)) current.stopReason = reason;
    if (current.job) await current.job.stop();
  };

  /* Answers true when AlianHub refuses this job, so that the next one can be tried. */
  const runOne = async (run, cid, bin) => {
    const runId = idOf(run);
    const agentName = run.agentName || null;
    let kickAfter = false;

    /* A job halted by signing out or by closing the app is left as it is, and goes on after the next start. */
    const leave = async (reason, summary, sessionId = null) => {
      current = null;
      kickAfter = reason === 'person' || (reason === 'here' && !paused);
      if (reason === 'person') {
        store.clear();
        stopped(runId, 'alianhub', summary);
      }
      if (reason === 'here') await endHere(runId, cid, summary);
      if (reason === 'pause') await rest(runId, cid, { reason: 'paused', sessionId });
      if (reason === 'asleep') await rest(runId, cid, { reason: 'asleep', sessionId });
      return false;
    };
    const leaveUnstarted = () => leave(current.stopReason, { files: savedFiles(store.get()), agentName });

    setBusy(true);
    current = { runId, job: null, stopReason: null };
    try {
      const mine = store.open(runId);
      const taken = await api.takeRun(runId, cid);
      /* A job that is already this PC's is handed out also while its agent is switched off here: it waits. */
      const agentOff = taken.code === 'agent_off';
      if ((agentOff || taken.outcome !== 'ok') && !STOPS.has(current.stopReason)) {
        log(`job ${runId} not taken (${taken.code || taken.outcome})`);
        if (BUSY_CODES.has(taken.code)) setStatus({ waiting: [...status.waiting.filter((w) => w.runId !== runId), { runId, teamId: run.teamId || null, waitsFor: taken.code === 'team_busy' ? 'team' : 'agent' }] });
        else kickAfter = taken.outcome === 'taken' || taken.outcome === 'gone';
        return agentOff || taken.outcome === 'refused';
      }
      if (current.stopReason) return await leaveUnstarted();
      const resume = (mine && mine.sessionId) || null;
      let place;
      try {
        place = prepareFolder(run);
      } catch (error) {
        log(`the job folder could not be made: ${error.message}`);
        kickAfter = true;
        await finish(runId, cid, { state: 'failed', reason: words.failedFolder });
        return false;
      }
      const { folder } = place;
      const tracker = createFileTracker({ fs, root: place.root, saved: (mine && mine.files) || {} });
      store.set({ runId, sessionId: resume, folder, restingUntil: null, restReason: null, finished: null, files: tracker.files() });

      const passes = await api.getPasses(runId, cid);
      if (current.stopReason) return await leaveUnstarted();
      const mcpUrl = passes.mcpUrl || mcpUrlFallback();
      if (passes.outcome !== 'ok' || !passes.lead || !passes.lead.token || !mcpUrl) {
        log(`no pass for job ${runId} (${passes.outcome})`);
        return passes.outcome === 'refused';
      }
      const given = Array.isArray(passes.passes) && passes.passes.length ? passes.passes : [{ ...passes.lead, role: 'lead' }];
      const left = Array.isArray(passes.left) ? passes.left : [];
      const isTeam = Boolean(run.teamId) || given.some((p) => p && p.role === 'helper') || left.length > 0;
      const team = planTeam({ passes: given, left });
      const atOnce = clampAtOnce(helpersAtOnce());
      const teamView = {
        runId,
        teamId: run.teamId ? String(run.teamId) : null,
        teamName: (run.team && run.team.name) || null,
        note: typeof run.note === 'string' ? run.note.trim().slice(0, 300) : '',
        taskName: (run.task && run.task.name) || null,
        roster: rosterOf(team).map((member) => (member.key === 'lead' && !member.name ? { ...member, name: run.agentName || '' } : member)),
        left: team.left,
        atOnce,
      };
      const kept = { folder, root: place.root, agentName };
      if (journal.runId !== runId) journal = { runId, team: teamView, steps: [], startedAt: now(), lastStepAt: now(), ...kept };
      else journal = { ...journal, team: teamView, lastStepAt: now(), ...kept };
      await api.reportState(runId, cid, { state: 'working' });
      if (current.stopReason) return await leaveUnstarted();
      setStatus({ phase: PHASE.WORKING, runId, agentName, restingUntil: null, restReason: null, step: null, team: teamView, trouble: null, waiting: status.waiting.filter((w) => w.runId !== runId) });

      try {
        current.job = startJob({
          bin, cwd: folder, root: place.root, copiesRoot: place.copiesRoot, mcpUrl, resume,
          ...teamJobOptions({ team, mcpUrl, lessons: lessonsFrom(taken.run, run).lessons, rules: passes.rules }),
          prompt: resume ? RESUME_PROMPT : promptFor(lessonsFrom(taken.run, run), isTeam ? team : null, atOnce, earlierTalk(run, teamView), { filesOff: Boolean(team.lead && team.lead.filesOff) }),
          log,
          onLine: onLine ? (line) => { try { onLine(line, runId); } catch (error) { log(`a line handler failed: ${error.message}`); } } : null,
          onEvent: (event) => {
            if (event.type === 'session' && event.sessionId) store.set({ sessionId: event.sessionId });
            if (tracker.note(event)) store.set({ files: tracker.files() });
            if (event.type === 'step') noteStep(event);
          },
        });
      } catch (error) {
        log(`Claude could not be started: ${error.message}`);
        kickAfter = true;
        await finish(runId, cid, { state: 'failed', reason: words.failedStart });
        return false;
      }
      const end = await current.job.done;
      const { stopReason } = current;
      current = null;
      /* An answer that was already there when a pause, a sleep or a quit ended the program still counts. */
      const answered = end.outcome === OUTCOME.DONE && Boolean(String(end.text || '').trim());
      const reason = answered && !STOPS.has(stopReason) ? null : stopReason;
      if (reason !== 'halt') {
        const resting = reason === 'pause' || reason === 'asleep';
        const outcome = (resting && OUTCOME.LIMIT) || (reason && 'stopped') || end.outcome;
        noteStep({ type: 'step', agent: 'lead', kind: outcome === OUTCOME.DONE ? 'jobDone' : 'jobEnds', outcome, resetsAt: reason ? null : end.resetsAt || null });
      }
      const summary = { files: tracker.present(), unfinished: tracker.unfinished(), agentName };
      if (reason) return await leave(reason, summary, end.sessionId);
      kickAfter = !stopReason;
      await settle(runId, cid, end, summary.files);
      return false;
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
    if (checking || stopping) {
      checkAgain = true;
      return;
    }
    checking = true;
    checkAgain = false;
    const no = checkNo;
    const outdated = () => paused || no !== checkNo;
    try {
      const cid = computerId();
      if (!cid) return;
      if (!(await deliver(cid)) || no !== checkNo) return;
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
      if (outdated()) return;
      if (!claude || !claude.ok) {
        setStatus({ phase: PHASE.NOT_READY, runId: null, step: null });
        return;
      }
      const list = await api.waitingRuns(cid);
      if (outdated()) return;
      if (list.outcome === 'failed') {
        const trouble = (await isOnline()) ? 'server_down' : 'offline';
        if (outdated()) return;
        const kept = store.get();
        const keptRun = kept && !kept.finished ? kept.runId : null;
        setStatus(keptRun ? { trouble, phase: PHASE.RESTING, runId: keptRun, restReason: trouble, restingUntil: null } : { trouble });
        return;
      }
      if (list.outcome !== 'ok') return;
      const held = heldWords(list.held) ? list.held : null;
      if (status.trouble !== held) setStatus({ trouble: held });
      const own = list.runs.filter((run) => String(run.computerId || '') === cid && run.status === 'running' && run.trigger !== 'talk');
      const queued = list.runs.filter((run) => run.status === 'queued' && !run.computerId);
      const waiting = queued.filter((run) => run.waitsFor).map((run) => ({ runId: idOf(run), teamId: run.teamId ? String(run.teamId) : null, waitsFor: run.waitsFor }));
      if (!sameList(waiting, status.waiting)) setStatus({ waiting });
      store.keepOnly(own.map(idOf));
      if (held) {
        const [mine] = own;
        setStatus({
          phase: mine ? PHASE.RESTING : PHASE.IDLE, runId: mine ? idOf(mine) : null, agentName: (mine && mine.agentName) || null,
          restingUntil: null, restReason: mine ? held : null, step: null,
        });
        return;
      }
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
      const picks = [...own, ...queued.filter((run) => !run.waitsFor)];
      const idle = () => setStatus({ phase: PHASE.IDLE, runId: null, restingUntil: null, restReason: null, step: null });
      if (!picks.length || (status.runId && status.runId !== idOf(picks[0]))) idle();
      for (const run of picks) {
        running = runOne(run, cid, claude.bin);
        if (!(await running) || outdated()) break;
        idle();
      }
    } finally {
      checking = false;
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

  /* Only a program at work is waited for: without one, a call to the server may be under way that takes long to answer. */
  const endRunning = async (reason) => {
    if (!current) return;
    const { job } = current;
    await endCurrent(reason);
    if (job && running) await running;
  };

  /* Signing out, a removed PC or closing the app: the job stops, its folder and its record stay for the next sign-in. */
  const halt = async () => {
    halted = true;
    checkNo += 1;
    if (poll) timers.clearInterval(poll);
    poll = null;
    wakeAt(null);
    setStatus({ phase: PHASE.OFF, runId: null, step: null });
    await endRunning('halt');
  };

  /* Pause everyone: every Claude program of the job ends now; the conversation id stays for Carry on. */
  const pause = async () => {
    paused = true;
    try { onPaused(true); } catch {}
    setStatus({ paused: true });
    await endRunning('pause');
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
      await endCurrent('here');
      if (running) await running;
      return true;
    }
    const saved = store.get();
    const runId = (saved && saved.runId) || status.runId;
    if (!runId) return false;
    /* A check whose list was asked for before the stop could start this job again. */
    checkNo += 1;
    stopping = true;
    try {
      await endHere(runId, computerId(), { files: savedFiles(saved), agentName: status.agentName });
    } finally {
      stopping = false;
    }
    if (!paused) kick();
    return true;
  };

  const forgetStop = () => setStatus({ lastStop: null });

  /* The PC goes to sleep: the job's programs end and it rests; after waking it carries on in the same conversation. */
  const suspend = () => endRunning('asleep');

  const resumed = () => {
    const kept = store.get();
    const wasResting = kept && !kept.finished && kept.restReason === 'asleep';
    setStatus({ wokeAt: wasResting ? now() : status.wokeAt });
    if (!halted) timers.setTimeout(() => { check().catch((error) => log(`job check failed: ${error.message}`)); }, wakeDelayMs);
  };

  const forgetWake = () => setStatus({ wokeAt: null });

  const forgetEnd = () => setStatus({ lastEnd: null });

  /* Words for the open conversation; false when no Claude program is running to take them. */
  const say = (text) => Boolean(current && current.job && current.job.say && current.job.say(text));

  const stopTask = (taskId) => Boolean(taskId && current && current.job && current.job.stopTask && current.job.stopTask(taskId));

  const runningId = () => (current && current.job ? current.runId : null);

  const steps = () => ({ runId: journal.runId, team: journal.team, steps: journal.steps.slice(), startedAt: journal.startedAt, lastStepAt: journal.lastStepAt });

  const notice = async (kind, payload = {}) => {
    if (kind === 'run.waiting' || kind === 'policy' || kind === 'agents.changed') return check();
    if (kind !== 'run.stop') return undefined;
    const runId = String(payload.runId || (payload.run && idOf(payload.run)) || '');
    if (!runId) return undefined;
    if (current && current.runId === runId) {
      await endCurrent('person');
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

  return { start, halt, check, notice, pause, carryOn, stop, forgetStop, suspend, resumed, forgetWake, forgetEnd, forgetAnswer, steps, say, stopTask, runningId, paused: () => paused, status: () => ({ ...status }) };
};

module.exports = { PHASE, RESUME_PROMPT, promptFor, lessonsFrom, idOf, createJobLoop };
