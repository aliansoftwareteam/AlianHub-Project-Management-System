const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { HEX_ID } = require('../../utils/mongo-handler/objectIdKeys');
const socketEmitter = require('../../event/socketEventEmitter');
const logger = require('../../Config/loggerConfig');
const telemetry = require('../../Config/telemetry');
const runs = require('./runs');
const runPasses = require('./runPasses');

const STATE = Object.freeze({ WORKING: 'working', RESTING: 'resting', DONE: 'done', FAILED: 'failed' });
const WAIT_REASONS = Object.freeze(['plan_limit', 'offline', 'asleep', 'signed_out', 'claude_signed_out', 'server_down', 'paused', 'folder_missing']);
const SILENT_MS = 24 * 60 * 60 * 1000;
const POSTING_MS = 2 * 60 * 1000;
const RESULT_MAX = 50000;
const REASON_MAX = 500;
const NOTE = Object.freeze({ WAITING: 'run.waiting', STOP: 'run.stop', REMOVED: 'computer.removed' });
const { STATUS } = runs;
/* A free helper's talk (./computerFreeTalk): never a job the PC picks up, and its answer is never posted on a task. */
const TALK = 'talk';
/* "Change it" after the job ended (./computerChange): only the PC that ran the first job may take it. */
const CHANGE = 'change';
const AGENT_OFF = 'agent_off';
const NOT_SHARED = 'not_shared';
const TALK_OVER = 'The talk ended without an answer.';

const REFUSAL = Object.freeze({
    RUN_NOT_FOUND: 'Run not found.',
    COMPUTER_NOT_FOUND: 'Computer not found.',
    COMPUTER_REMOVED: 'This computer was removed from AlianHub. Sign in again to add it back.',
    COMPUTER_ID: 'computerId is required.',
    TAKEN: 'Another computer took this run.',
    OTHER_COMPUTER: 'This job is for another of your computers.',
    NOT_TAKEN: 'This computer has not taken this run.',
    AGENT_OFF: 'This agent is switched off on this computer.',
    TEAM_BUSY: 'This team is already on a job. This one waits until that job ends.',
    AGENT_BUSY: 'An agent of this job is already on another job. This one waits until that job ends.',
    STATE: `state must be one of ${Object.values(STATE).join(', ')}.`,
    REASON: `reason must be one of ${WAIT_REASONS.join(', ')}.`,
    RESUME_AT: 'resumeAt must be a date.',
    RESULT: 'result must be the text of the answer.',
    POSTING: 'The answer is being posted on the task. Please report it again in a minute.',
    FAILED_REASON: 'reason must say in plain words why the run failed.',
});

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const isId = (id) => HEX_ID.test(String(id || ''));
const KEPT_CONTROLS = new Set([9, 10, 13]);
const printable = (ch) => { const code = ch.charCodeAt(0); return KEPT_CONTROLS.has(code) || (code >= 32 && code !== 127); };
const textOf = (value, max) => Array.from(String(value == null ? '' : value)).filter(printable).join('').trim().slice(0, max);
const runQuery = (companyId, data, method) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_RUNS, data }, method);

/* Notes for the owner's own sockets (socket/controller/agentSocket.js); never the workspace. */
const tellOwner = (companyId, ownerId, note, ids) => {
    if (!ownerId) return;
    socketEmitter.emit('update', {
        type: 'update', module: 'agent', companyId: String(companyId),
        data: { kind: note, userId: String(ownerId), ...ids }, updatedFields: { kind: note }, actor: { kind: 'person' }, depth: 1,
    });
};

const agentOf = (companyId, agentId) => (isId(agentId) ? MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ _id: oid(agentId) }] }, 'findOne') : Promise.resolve(null));

/* An agent that runs on its owner's computer and is not deleted; null for any other. */
const agentOnComputer = async (companyId, agentId) => {
    const agent = isId(agentId) ? await runs.getAgent(companyId, agentId) : null;
    return runs.onComputer(agent) ? agent : null;
};

const ownerOfRun = async (companyId, run) => {
    const agent = await agentOf(companyId, run.agentId);
    return agent && agent.ownerId ? String(agent.ownerId) : '';
};

const announceWaiting = (companyId, agent, run) => {
    tellOwner(companyId, agent && agent.ownerId, NOTE.WAITING, { runId: String(run._id), agentId: String(run.agentId) });
};

/* Ending a computer run, by any path, takes its passes back; a person's stop also tells the PC. */
const afterEnd = async (companyId, run) => {
    try {
        await runPasses.revoke(companyId, run._id);
        if (run.status === STATUS.STOPPED) tellOwner(companyId, await ownerOfRun(companyId, run), NOTE.STOP, { runId: String(run._id), computerId: run.computerId ? String(run.computerId) : null });
    } catch (e) {
        logger.error(`[agent-computer-run] ${run._id}: after the end: ${e.message}`);
    }
};

/* Someone else's run answers as not found, so a member learns nothing of another's runs. */
const ownedRun = async (companyId, ownerId, runId) => {
    if (!isId(runId)) return null;
    const run = await runs.get(companyId, runId);
    if (!run || !runs.onComputer(run)) return null;
    return (await ownerOfRun(companyId, run)) === String(ownerId) ? run : null;
};

const computerQuery = (companyId, filter) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_COMPUTERS, data: [filter] }, 'findOne');

const ownComputer = async (companyId, ownerId, computerId) => {
    if (!isId(computerId)) return { error: computerId ? REFUSAL.COMPUTER_NOT_FOUND : REFUSAL.COMPUTER_ID, status: computerId ? 404 : 400 };
    const computer = await computerQuery(companyId, { _id: oid(computerId), ownerId: String(ownerId) });
    if (!computer) return { error: REFUSAL.COMPUTER_NOT_FOUND, status: 404 };
    if (computer.removedAt) return { error: REFUSAL.COMPUTER_REMOVED, status: 410 };
    return { computer };
};

/* The PC calling: the one it names, or else the one registered under the session it calls with. */
const callingComputer = async (companyId, { ownerId, computerId, sessionId }) => {
    if (computerId || !sessionId) return ownComputer(companyId, ownerId, computerId);
    const bySession = await computerQuery(companyId, { ownerId: String(ownerId), sessionId: String(sessionId), removedAt: { $exists: false } });
    return bySession ? { computer: bySession } : { error: REFUSAL.COMPUTER_ID, status: 400 };
};

const nameOfComputer = async (companyId, computerId) => {
    const row = isId(computerId) ? await computerQuery(companyId, { _id: oid(computerId) }) : null;
    return row ? row.name : '';
};

const taskOf = async (companyId, taskId) => {
    if (!isId(taskId)) return null;
    const task = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.TASKS, data: [{ _id: oid(taskId) }, { TaskName: 1, TaskKey: 1, ProjectID: 1 }] }, 'findOne').catch(() => null);
    return task ? { _id: String(task._id), key: task.TaskKey || '', name: task.TaskName || '' } : null;
};

const noteOf = (run) => {
    const mention = (run.actions || []).find((a) => a && a.action === 'mention' && a.note);
    return mention ? mention.note : '';
};

/* The start of a run that runs.start does not make: a free talk (./computerFreeTalk) and a change after its job ended (./computerChange). */
const newRun = async (companyId, { agent, userId, trigger, now }) => {
    const pinned = await require('./revisions').pinFor(companyId, agent, null);
    return {
        agentId: String(agent._id), agentName: agent.name, skill: null, trigger, viaAccount: 'personal', triggerDepth: 0, startedBy: String(userId), startedAt: now, elapsedMs: 0,
        spend: { tokens: 0, usd: 0, model: null, billedToWorkspace: false }, reservedUsd: 0, runsOn: runs.RUNS_ON.COMPUTER, waitReason: null,
        actions: [], proposals: [], refusals: 0, decisions: [], notifyMe: false,
        agentRevision: pinned.agentRevision, skillRevision: pinned.skillRevision, traceId: telemetry.traceIdNow() || telemetry.newTraceId(),
    };
};

const teamOf = async (companyId, run) => {
    if (!run.teamId) return null;
    const { name, folderName } = await require('./teams').basicsOfTeam(companyId, run.teamId);
    return { _id: String(run.teamId), name, folderName };
};

const viewOf = async (companyId, run, extra = {}) => {
    const team = await teamOf(companyId, run);
    return viewWith(run, team, await taskOf(companyId, run.taskId), extra);
};

const viewWith = (run, team, task, extra) => ({
    _id: String(run._id), agentId: String(run.agentId), agentName: run.agentName || '', status: run.status, trigger: run.trigger || 'manual',
    teamId: run.teamId ? String(run.teamId) : null, team: team ? { _id: team._id, name: team.name } : null, teamFolder: team ? team.folderName : '',
    helperIds: (run.helperIds || []).map(String),
    taskId: run.taskId || null, projectId: run.projectId ? String(run.projectId) : null, task, note: noteOf(run),
    computerId: run.computerId || null, startedAt: run.startedAt || null, takenAt: run.takenAt || null, lastSeenAt: run.lastSeenAt || null,
    waitReason: run.waitReason || null, resumeAt: run.resumeAt || null, finishedAt: run.finishedAt || null, result: run.result || null,
    ...(run.trigger === CHANGE ? { change: { proposalId: run.changeOf || null, fromRunId: run.fromRunId || null, words: run.changeWords || '', was: run.changeWas || '' } } : {}),
    ...extra,
});

/* What the PC is given to start a job: the run, and the project's lessons for the lead's instructions. */
const jobViewOf = async (companyId, run, extra = {}, read = new Map()) => {
    const lessons = await require('./lessons').forRun(companyId, run, read).catch((e) => {
        logger.error(`[agent-computer-run] ${run._id}: lessons were not read: ${e.message}`);
        return [];
    });
    return viewOf(companyId, run, { ...extra, lessons });
};

const BUSY = Object.freeze({ TEAM: 'team', AGENT: 'agent' });

/* A team works one job at a time, and an agent is in one team's job at a time. Two jobs of agents working
 * alone may still run side by side, as before teams, but never two of one agent on the same task, wherever they run.
 * Answers why the run has to wait, or null; `counts` leaves out a job that is no reason to. */
const busyWith = async (companyId, run, counts = () => true) => {
    const ids = runPasses.agentsOfRun(run);
    const shares = [{ agentId: { $in: ids } }, { helperIds: { $in: ids } }];
    const overlap = run.teamId ? [{ teamId: String(run.teamId) }, ...shares] : shares.map((share) => ({ ...share, teamId: { $type: 'string' } }));
    const sameTask = run.taskId ? [{ agentId: String(run.agentId), taskId: String(run.taskId) }] : [];
    const others = ((await runQuery(companyId, [{ status: STATUS.RUNNING, $or: [{ runsOn: runs.RUNS_ON.COMPUTER, $or: overlap }, ...sameTask] }, '_id teamId takenAt'], 'find')) || [])
        .filter((other) => String(other._id) !== String(run._id) && counts(other));
    if (!others.length) return null;
    return run.teamId && others.some((other) => String(other.teamId || '') === String(run.teamId)) ? BUSY.TEAM : BUSY.AGENT;
};

const refusedAsBusy = (busy) => ({ error: busy === BUSY.TEAM ? REFUSAL.TEAM_BUSY : REFUSAL.AGENT_BUSY, status: 409, code: `${busy}_busy`, takenBy: null });

const conditional = async (companyId, filter, set, more = {}) => {
    const updated = await runQuery(companyId, [filter, { $set: set, ...more }, { returnDocument: 'after' }], 'findOneAndUpdate');
    if (updated) runs.emitRun(companyId, updated);
    return updated;
};

const refusedBy = (held) => ({ error: held.reason, status: 409, code: held.code });

const forThis = (computerId) => [{ forComputerId: null }, { forComputerId: String(computerId) }];

const takenByThis = (run, computerId) => run.status === STATUS.RUNNING && String(run.computerId || '') === String(computerId);

const takenBefore = (one, other) => {
    const at = (run) => new Date(run.takenAt || 0).getTime();
    return at(one) < at(other) || (at(one) === at(other) && String(one._id) < String(other._id));
};

/* Two PCs can each take a job of one team, or of one agent, before either sees the other's: the later one goes back. */
const givenBack = async (companyId, won) => {
    const busy = await busyWith(companyId, won, (other) => takenBefore(other, won));
    if (!busy) return null;
    const back = await conditional(companyId, { _id: won._id, status: STATUS.RUNNING, computerId: won.computerId }, {
        status: STATUS.QUEUED, computerId: null, takenAt: null, lastSeenAt: null,
    }).catch((e) => { if (!runs.isDuplicateKey(e)) throw e; });
    return back ? refusedAsBusy(busy) : null;
};

/* One conditional update decides the race: only the PC whose write finds the run still queued and untaken wins. The
 * database says when, so the jobs taken through several servers stand in one order. */
const take = async (companyId, { ownerId, runId, computerId, now = new Date() }) => {
    const run = await ownedRun(companyId, ownerId, runId);
    if (!run) return { error: REFUSAL.RUN_NOT_FOUND, status: 404 };
    const pc = await ownComputer(companyId, ownerId, computerId);
    if (pc.error) return pc;
    const id = String(pc.computer._id);
    const on = require('./computerAgents').isOn(pc.computer, await agentOf(companyId, run.agentId), ownerId);
    if (takenByThis(run, id)) return { run: await jobViewOf(companyId, run), taken: false, ...(on ? {} : { code: AGENT_OFF }) };
    if (!on) return { error: REFUSAL.AGENT_OFF, status: 403, code: AGENT_OFF };
    if (run.forComputerId && String(run.forComputerId) !== id) return { error: REFUSAL.OTHER_COMPUTER, status: 409, code: 'other_computer', takenBy: await nameOfComputer(companyId, run.forComputerId) };
    if (run.status === STATUS.QUEUED && !run.computerId) {
        const held = await runs.workspaceHold(companyId, run);
        if (held) return refusedBy(held);
        const busy = await busyWith(companyId, run);
        if (busy) return refusedAsBusy(busy);
    }
    let won;
    try {
        won = await conditional(companyId, { _id: run._id, status: STATUS.QUEUED, runsOn: runs.RUNS_ON.COMPUTER, computerId: null, $or: forThis(id) }, {
            status: STATUS.RUNNING, computerId: id, lastSeenAt: now, waitReason: null,
        }, { $currentDate: { takenAt: true } });
    } catch (e) {
        if (!runs.isDuplicateKey(e)) throw e;
        return refusedAsBusy(BUSY.AGENT);
    }
    if (won) return (await givenBack(companyId, won)) || { run: await jobViewOf(companyId, won), taken: true };
    const current = await runs.get(companyId, run._id);
    if (current && takenByThis(current, id)) return { run: await jobViewOf(companyId, current), taken: false };
    if (current && current.computerId) return { error: REFUSAL.TAKEN, status: 409, takenBy: await nameOfComputer(companyId, current.computerId) };
    return { error: `Run is already ${current ? current.status : 'gone'}.`, status: 409, takenBy: null };
};

/* What this PC may take, oldest first, and what it already took and has not finished. `held` is why none of it may
 * start or go on right now. */
const waiting = async (companyId, { ownerId, computerId }) => {
    const pc = await ownComputer(companyId, ownerId, computerId);
    if (pc.error) return pc;
    const agents = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ ownerId: String(ownerId) }, '_id ownerId'] }, 'find');
    const { isOn } = require('./computerAgents');
    const onHere = (agents || []).filter((a) => isOn(pc.computer, a, ownerId)).map((a) => String(a._id));
    const rows = await runQuery(companyId, [{
        runsOn: runs.RUNS_ON.COMPUTER, trigger: { $ne: TALK },
        $or: [
            { status: STATUS.QUEUED, computerId: null, agentId: { $in: onHere }, $or: forThis(pc.computer._id) },
            { status: STATUS.RUNNING, computerId: String(pc.computer._id) },
        ],
    }, {}, { sort: { startedAt: 1 }, limit: 200 }], 'find');
    const waitsFor = async (row) => (row.status === STATUS.QUEUED ? busyWith(companyId, row) : null);
    const lessonsRead = new Map();
    const held = await runs.workspaceHold(companyId, { runsOn: runs.RUNS_ON.COMPUTER });
    return { held: held ? held.code : null, runs: await Promise.all((rows || []).map(async (row) => jobViewOf(companyId, row, { waitsFor: await waitsFor(row) }, lessonsRead))) };
};

const runOfThisComputer = async (companyId, { ownerId, runId, computerId, sessionId }) => {
    const run = await ownedRun(companyId, ownerId, runId);
    if (!run) return { error: REFUSAL.RUN_NOT_FOUND, status: 404 };
    const pc = await callingComputer(companyId, { ownerId, computerId, sessionId });
    if (pc.error) return pc;
    const id = String(pc.computer._id);
    if (String(run.computerId || '') !== id) {
        return run.computerId
            ? { error: REFUSAL.TAKEN, status: 409, takenBy: await nameOfComputer(companyId, run.computerId) }
            : { error: REFUSAL.NOT_TAKEN, status: 409 };
    }
    return { run, computerId: id };
};

/* The helpers that work in this job: each with its own pass, unless it is held back, is no longer shared with the
 * person or is switched off on this PC. */
const helpersOf = async (companyId, run, computerId, ownerId) => {
    const audience = require('./agentAudience');
    const { heldBackOf, isOn } = require('./computerAgents');
    const working = [];
    const left = [];
    if (!(run.helperIds || []).length) return { working, left };
    const [computer, person] = await Promise.all([computerQuery(companyId, { _id: oid(computerId) }), audience.personOf(companyId, ownerId)]);
    const whyLeft = (agent) => {
        if (!agent) return 'deleted';
        if (!audience.mayUse(agent, person)) return NOT_SHARED;
        return heldBackOf(agent) || (isOn(computer, agent, ownerId) ? null : 'off');
    };
    for (const id of run.helperIds.map(String)) {
        // eslint-disable-next-line no-await-in-loop
        const agent = await agentOf(companyId, id);
        const heldBack = whyLeft(agent);
        if (heldBack) left.push({ agentId: id, heldBack });
        else working.push({ agent, role: runPasses.ROLE.HELPER });
    }
    return { working, left };
};

/* Each pass carries what its agent brings to the job, so the PC can put it in that agent's own instructions, and its
 * choice for the files in the job's folder held to the workspace's master `limits`, which the PC's folder fence keeps. */
const withAbout = async (companyId, minted, agents, limits) => {
    const abilities = require('./agentAbilities');
    const actionChoices = require('./actionChoices');
    const library = await abilities.libraryOf(companyId).catch(() => new Map());
    const byId = new Map(agents.map((agent) => [String(agent._id), agent]));
    const abouts = new Map(await Promise.all(agents.map(async (agent) => [String(agent._id), await abilities.aboutOf(companyId, agent, library)])));
    return minted.map((pass) => ({
        ...pass,
        about: abouts.get(String(pass.agentId)) || null,
        files: actionChoices.stricterOf(actionChoices.ownChoice(byId.get(String(pass.agentId)), actionChoices.KIND.FILES), limits[actionChoices.KIND.FILES]),
    }));
};

const passes = async (companyId, { ownerId, runId, computerId, sessionId, now = new Date() }) => {
    const mine = await runOfThisComputer(companyId, { ownerId, runId, computerId, sessionId });
    if (mine.error) return mine;
    if (mine.run.status !== STATUS.RUNNING) return { error: `Run is already ${mine.run.status}.`, status: 409 };
    const held = await runs.workspaceHold(companyId, mine.run);
    if (held) return refusedBy(held);
    const agent = await runs.getAgent(companyId, mine.run.agentId);
    if (!agent) return { error: 'The run\'s agent was deleted.', status: 409 };
    // The PC names the task in its first message to the agent, before the agent reads anything.
    if (mine.run.taskId) await require('./outsideWords').noted(companyId, mine.run._id, { taskIds: [mine.run.taskId] });
    const helpers = await helpersOf(companyId, mine.run, mine.computerId, ownerId);
    const rules = await require('./masterRules').read(companyId);
    const minted = await runPasses.mint(companyId, {
        run: mine.run, agents: [{ agent, role: runPasses.ROLE.LEAD }, ...helpers.working], ownerId, computerName: await nameOfComputer(companyId, mine.computerId), now,
    });
    const mcpUrl = `${String(process.env.APIURL || '').replace(/\/$/, '')}/mcp?companyId=${companyId}`;
    const passed = await withAbout(companyId, minted, [agent, ...helpers.working.map((member) => member.agent)], rules.limits);
    return { passes: passed, mcpUrl, left: helpers.left, rules: require('./masterRules').textOf(rules) };
};

const dateOf = (value) => {
    if (value === undefined || value === null || value === '') return { date: null };
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? { error: REFUSAL.RESUME_AT } : { date };
};

const ending = (status, run, now) => ({ ...runs.terminalUpdate(status, now), elapsedMs: Math.max(0, now.getTime() - new Date(run.startedAt || now).getTime()), waitReason: null, resumeAt: null });

const agentActor = (agent, run, ownerId, computerName) => ({
    kind: 'agent', userId: String(ownerId), agentId: String(agent._id), agentName: agent.name || run.agentName || 'Agent',
    runId: String(run._id), viaAccount: 'personal', tokenId: null, tokenName: null,
    computerId: run.computerId ? String(run.computerId) : null, computerName: computerName || '',
});

/* Through the one path every agent's change takes (./actions), so the comment is the agent's, held to its rights. */
const postResult = async (companyId, run, ownerId) => {
    if (run.trigger === TALK) return { posted: false, reason: 'A talk with the person is kept on the run only.' };
    if (!run.taskId) return { posted: false, reason: 'The run has no task.' };
    const agent = await agentOf(companyId, run.agentId);
    if (!agent) return { posted: false, reason: 'The run\'s agent was deleted.' };
    const { escapeCommentText } = require('../Comments/helpers/plainText');
    const body = escapeCommentText(run.result);
    try {
        const held = await require('./computerResultChoice').heldResult(companyId, { run, agent, body });
        if (held) return held;
        const out = await require('./actions').perform({
            companyId, actor: agentActor(agent, run, ownerId, await nameOfComputer(companyId, run.computerId)), action: 'task.comment',
            params: { taskId: String(run.taskId), body },
            reason: 'the result of a run on its owner\'s computer', allowedActions: agent.allowedActions,
        });
        const commentId = out && out.result && out.result.commentId ? String(out.result.commentId) : null;
        if (commentId) await runQuery(companyId, [{ _id: run._id }, { $set: { commentId } }], 'updateOne');
        return { posted: true, commentId };
    } catch (e) {
        logger.error(`[agent-computer-run] ${run._id}: the result was not posted: ${e.message}`);
        await runQuery(companyId, [{ _id: run._id }, { $set: { error: `The result was not posted: ${String(e.message).slice(0, REASON_MAX)}` } }], 'updateOne').catch(() => {});
        return { posted: false, reason: e.message };
    }
};

/* What a call that was cut off already made of the answer: its comment, or the question whether to post it. */
const madeOfResult = async (companyId, run) => {
    const { escapeCommentText } = require('../Comments/helpers/plainText');
    const { taskIdMatch } = require('../Comments/helpers/taskIdMatch');
    const comment = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.COMMENTS, data: [{ taskId: taskIdMatch(run.taskId), runId: String(run._id), message: escapeCommentText(run.result) }, '_id'],
    }, 'findOne');
    if (!comment) return require('./computerResultChoice').askedAlready(companyId, run);
    const commentId = String(comment._id);
    await runQuery(companyId, [{ _id: run._id }, { $set: { commentId } }], 'updateOne');
    return { posted: true, commentId };
};

/* Only the call that holds `postingAt` posts the answer, so two reports at once never post it twice. */
const postHeld = async (companyId, run, ownerId, { again = false } = {}) => {
    try {
        return (again && await madeOfResult(companyId, run)) || await postResult(companyId, run, ownerId);
    } finally {
        await runQuery(companyId, [{ _id: run._id }, { $set: { postingAt: null } }], 'updateOne').catch(() => {});
    }
};

const finishOnce = async (companyId, mine, status, fields, now) => {
    const ended = await conditional(companyId, { _id: mine.run._id, status: STATUS.RUNNING, computerId: mine.computerId }, { ...ending(status, mine.run, now), ...fields });
    if (ended) await afterEnd(companyId, ended);
    return ended;
};

const alreadyEnded = async (companyId, run, status) => (run.status === status ? { run: await viewOf(companyId, run), repeated: true } : { error: `Run is already ${run.status}.`, status: 409 });

/* For a talk its PC left open: nobody is there to answer it any more. */
const endTalk = async (companyId, run, now = new Date()) => {
    const ended = await conditional(companyId, { _id: run._id, status: STATUS.RUNNING }, { ...ending(STATUS.FAILED, run, now), outcome: TALK_OVER, error: TALK_OVER });
    if (ended) await afterEnd(companyId, ended);
    return ended;
};

/* A server that stopped between ending the job and posting its answer leaves the answer to this next report. */
const doneAgain = async (companyId, run, ownerId, now) => {
    const ended = await alreadyEnded(companyId, run, STATUS.DONE);
    if (ended.error || run.commentId || !run.taskId || run.trigger === TALK) return ended;
    const held = await runQuery(companyId, [
        { _id: run._id, commentId: null, $or: [{ postingAt: null }, { postingAt: { $lt: new Date(now.getTime() - POSTING_MS) } }] },
        { $set: { postingAt: now, error: null } }, { returnDocument: 'after' },
    ], 'findOneAndUpdate');
    if (!held) return { error: REFUSAL.POSTING, status: 503 };
    return { ...ended, comment: await postHeld(companyId, held, ownerId, { again: true }) };
};

const setState = async (companyId, { ownerId, runId, computerId, sessionId, state, reason, result, resumeAt, now = new Date() }) => {
    if (!Object.values(STATE).includes(state)) return { error: REFUSAL.STATE, status: 400 };
    const mine = await runOfThisComputer(companyId, { ownerId, runId, computerId, sessionId });
    if (mine.error) return mine;
    const open = { _id: mine.run._id, status: STATUS.RUNNING, computerId: mine.computerId };

    if (state === STATE.WORKING || state === STATE.RESTING) {
        let set = { lastSeenAt: now, waitReason: null, resumeAt: null, offlineToldAt: null };
        if (state === STATE.RESTING) {
            if (!WAIT_REASONS.includes(reason)) return { error: REFUSAL.REASON, status: 400 };
            const when = dateOf(resumeAt);
            if (when.error) return { error: when.error, status: 400 };
            set = { ...set, waitReason: reason, resumeAt: when.date };
        }
        const updated = await conditional(companyId, open, set);
        if (!updated) return { error: `Run is already ${(await runs.get(companyId, mine.run._id) || {}).status || 'gone'}.`, status: 409 };
        return { run: await viewOf(companyId, updated) };
    }

    if (state === STATE.DONE) {
        if (mine.run.status !== STATUS.RUNNING) return doneAgain(companyId, mine.run, ownerId, now);
        const text = textOf(result, RESULT_MAX);
        if (!text) return { error: REFUSAL.RESULT, status: 400 };
        const talked = mine.run.trigger === TALK;
        if (talked) await require('./computerTalk').keepAnswer(companyId, mine.run, text, now);
        const ended = await finishOnce(companyId, mine, STATUS.DONE, { ...(talked ? {} : { result: text, postingAt: now }), outcome: 'done on its owner\'s computer' }, now);
        if (!ended) return doneAgain(companyId, await runs.get(companyId, mine.run._id), ownerId, now);
        const comment = await postHeld(companyId, ended, ownerId);
        return { run: await viewOf(companyId, ended), comment };
    }

    if (mine.run.status !== STATUS.RUNNING) return alreadyEnded(companyId, mine.run, STATUS.FAILED);
    const why = textOf(reason, REASON_MAX);
    if (!why) return { error: REFUSAL.FAILED_REASON, status: 400 };
    const ended = await finishOnce(companyId, mine, STATUS.FAILED, { outcome: why, error: why }, now);
    if (!ended) return alreadyEnded(companyId, await runs.get(companyId, mine.run._id), STATUS.FAILED);
    return { run: await viewOf(companyId, ended) };
};

/* A sign of life from the PC is one from each run it is working on. */
const stampAlive = async (companyId, computerId, now = new Date()) => {
    const own = { computerId: String(computerId), status: STATUS.RUNNING, runsOn: runs.RUNS_ON.COMPUTER };
    await runQuery(companyId, [own, { $set: { lastSeenAt: now } }], 'updateMany');
    await runQuery(companyId, [{ ...own, waitReason: 'offline' }, { $set: { waitReason: null, offlineToldAt: null } }], 'updateMany');
};

const tellOwnerOffline = async (companyId, run, ownerId) => {
    const { handleNotificationtFun } = require('../notification/prepare-notification-data/controllerV2');
    const { Notification_key } = require('../../Config/notificationKey');
    await handleNotificationtFun({ body: {
        createdAt: new Date(), updatedAt: new Date(),
        key: Notification_key.TASK_NOTIFICATION, type: 'tasks', changeType: 'agent_run',
        changeData: { runId: String(run._id), agentId: String(run.agentId), status: run.status, outcome: 'offline' },
        message: `${run.agentName || 'Agent'} is waiting: the computer running it has not been heard from for a day`,
        companyId: String(companyId), projectId: String(run.projectId || ''), taskId: String(run.taskId || ''),
        userId: String(run.agentId), assigneeUsers: [ownerId], notSeen: [ownerId],
        isSelected: false, folderId: '', sprintId: '', comments_id: '',
    } });
};

/* A job whose PC has been silent for a day waits as offline and its owner is told once; it is not failed. A talk ends. */
const markSilent = async (companyId, now = new Date()) => {
    const silent = { status: STATUS.RUNNING, runsOn: runs.RUNS_ON.COMPUTER, lastSeenAt: { $lt: new Date(now.getTime() - SILENT_MS) }, offlineToldAt: null };
    const rows = await runQuery(companyId, [silent, '_id trigger startedAt'], 'find');
    let marked = 0;
    for (const row of rows || []) {
        if (row.trigger === TALK) {
            // eslint-disable-next-line no-await-in-loop
            await endTalk(companyId, row, now);
            continue;
        }
        // eslint-disable-next-line no-await-in-loop
        const updated = await conditional(companyId, { ...silent, _id: row._id }, { waitReason: 'offline', offlineToldAt: now });
        if (!updated) continue;
        marked += 1;
        // eslint-disable-next-line no-await-in-loop
        const ownerId = await ownerOfRun(companyId, updated);
        // eslint-disable-next-line no-await-in-loop
        if (ownerId) await tellOwnerOffline(companyId, updated, ownerId).catch((e) => logger.error(`[agent-computer-run] ${updated._id}: the owner was not told: ${e.message}`));
    }
    return { marked };
};

module.exports = { TALK, CHANGE, STATE, WAIT_REASONS, SILENT_MS, NOTE, REFUSAL, BUSY, AGENT_OFF, viewOf, tellOwner, ownedRun, ownerOfRun, agentOnComputer, newRun, textOf, taskOf, noteOf, announceWaiting, afterEnd, ownComputer, nameOfComputer, take, waiting, passes, endTalk, setState, stampAlive, markSilent };
