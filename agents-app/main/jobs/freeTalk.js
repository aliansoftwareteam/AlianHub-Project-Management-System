const nodeFs = require('fs');
const { OUTCOME } = require('../claude/parser');
const { planTeam, teamJobOptions } = require('../claude/team');
const { heldWords } = require('../../renderer/waitView');
const { createTalkEnds } = require('./talkEnds');

const KEEP_MS = 5 * 60 * 1000;
const NO_ANSWER = Object.freeze({ state: 'failed', reason: 'The talk ended without an answer.' });
const KEEP_FOR_RETRY = new Set(['failed', 'signedOut']);

const promptFor = (agent, text, { filesOff = false } = {}) => {
  const lines = [
    `You are the AlianHub agent "${agent.name || 'Agent'}", talking with the person on their computer.`,
  ];
  if (agent.description && String(agent.description).trim()) lines.push(`What you are for: ${String(agent.description).trim()}`);
  lines.push(
    `Answer the person in a few plain lines, as yourself, like a helpful colleague. Never mention tool names, ids or folders unless they ask. ${filesOff ? 'Use only your own AlianHub tools: you may not open or change files on this computer.' : 'Use only your own AlianHub tools and the files in the current folder.'}`,
    'Do not change anything in AlianHub unless the person asks you to.',
    '',
    `The person says: ${text}`,
  );
  return lines.join('\n');
};

const realPath = (fs, dir) => (fs.realpathSync.native ? fs.realpathSync.native(dir) : fs.realpathSync(dir));

/*
 * A free helper's own short conversation (F10.2): each message is a run of that agent alone on the server, and a short
 * Claude program here with only that agent's pass. A message within KEEP_MS of the last answer resumes the same
 * conversation. One talk at a time. `ends` (./talkEnds) holds what AlianHub hasn't heard yet.
 */
const createFreeTalk = ({
  api, computerId, ready, startJob, rootFolder, ends = createTalkEnds(), mcpUrlFallback = () => null,
  fs = nodeFs, now = Date.now, keepMs = KEEP_MS, log = () => {}, onBusy = () => {},
}) => {
  const kept = new Map();
  let current = null;

  const conversationOf = (agentId) => {
    const prior = kept.get(agentId);
    if (!prior) return null;
    if (now() - prior.at > keepMs) {
      kept.delete(agentId);
      return null;
    }
    return prior.sessionId;
  };

  const send = async ({ runId, cid, body }) => {
    const sent = await api.reportState(runId, cid, body).catch(() => ({ outcome: 'failed' }));
    if (KEEP_FOR_RETRY.has(sent.outcome)) {
      log(`the end of the talk ${runId} was not delivered (${sent.outcome}); it is tried again`);
      return false;
    }
    ends.remove(runId);
    return true;
  };

  const end = (runId, cid, body) => {
    ends.set({ runId, cid, body });
    return send({ runId, cid, body });
  };

  /* Ends that AlianHub didn't get before, also of a talk that was open when the app closed. The talk under way sends its own. */
  const deliver = async () => {
    for (const unsent of ends.all()) {
      if (!(current && current.runId === unsent.runId) && !(await send(unsent))) return;
    }
  };

  const keepTurn = (runId, cid, body) => api.postTalk(runId, { ...body, computerId: cid })
    .then((sent) => { if (sent.outcome !== 'ok') log(`a talk turn was not kept in AlianHub (${sent.outcome})`); })
    .catch((error) => log(`a talk turn was not kept in AlianHub: ${error.message}`));

  const stoppedIn = async (runId, cid, agent) => {
    await end(runId, cid, NO_ANSWER);
    return { outcome: 'stopped', name: agent.name };
  };

  const answerIn = async ({ runId, agent, agentId, text, cid, bin }) => {
    if (current.stopped) return stoppedIn(runId, cid, agent);
    const passes = await api.getPasses(runId, cid);
    if (current.stopped) return stoppedIn(runId, cid, agent);
    const mcpUrl = passes.mcpUrl || mcpUrlFallback();
    if (passes.outcome !== 'ok' || !passes.lead || !passes.lead.token || !mcpUrl) throw new Error(`no pass for the talk (${passes.outcome})`);
    fs.mkdirSync(rootFolder(), { recursive: true });
    const root = realPath(fs, rootFolder());
    keepTurn(runId, cid, { from: 'person', agentId, text });
    const resume = conversationOf(agentId);
    let sessionId = resume;
    const team = planTeam({ passes: [{ ...passes.lead, role: 'lead' }] });
    current.job = startJob({
      bin, cwd: root, root, copiesRoot: root, mcpUrl, resume,
      ...teamJobOptions({ team, mcpUrl, rules: passes.rules }),
      prompt: resume ? text : promptFor(agent, text, { filesOff: team.lead.filesOff }),
      log,
      onEvent: (event) => { if (event.type === 'session' && event.sessionId) sessionId = event.sessionId; },
    });
    const done = (await current.job.done) || {};
    const answer = String(done.text || '').trim();
    if (done.sessionId) sessionId = done.sessionId;
    if (done.outcome === OUTCOME.DONE && answer) {
      if (sessionId) kept.set(agentId, { sessionId, at: now() });
      keepTurn(runId, cid, { from: 'agent', agentId, text: answer.slice(0, 4000) });
      await end(runId, cid, { state: 'done', result: answer });
      return { outcome: 'answered', text: answer, name: agent.name };
    }
    if (current.stopped) return stoppedIn(runId, cid, agent);
    await end(runId, cid, NO_ANSWER);
    return { outcome: done.outcome === OUTCOME.LIMIT ? 'limit' : 'failed', name: agent.name };
  };

  const converse = async ({ agentId, text, cid, bin }) => {
    await deliver();
    if (current.stopped) return { outcome: 'stopped' };
    const started = await api.startTalk(agentId, cid, text);
    if (started.outcome !== 'ok' || !started.run) {
      if (started.code === 'agent_busy') return { outcome: 'helperBusy' };
      if (started.code === 'agent_off') return { outcome: 'off' };
      if (heldWords(started.code)) return { outcome: 'held', key: heldWords(started.code) };
      return { outcome: 'failed' };
    }
    const runId = String(started.run._id);
    const agent = { name: started.run.agentName || '', ...(started.agent || {}) };
    current.runId = runId;
    ends.set({ runId, cid, body: NO_ANSWER });
    try {
      return await answerIn({ runId, agent, agentId, text, cid, bin });
    } catch (error) {
      log(`a talk failed: ${error.message}`);
      await end(runId, cid, NO_ANSWER);
      return { outcome: 'failed', name: agent.name };
    }
  };

  const talkWith = async (agentId, text, cid) => {
    try {
      const claude = await ready();
      if (current.stopped) return { outcome: 'stopped' };
      if (!claude || !claude.ok) return { outcome: 'notReady' };
      return await converse({ agentId, text, cid, bin: claude.bin });
    } catch (error) {
      log(`a talk failed: ${error.message}`);
      return { outcome: 'failed' };
    } finally {
      current = null;
      onBusy(false);
    }
  };

  /* `agentId` is a computer agent of the person that is not in a running job here; `text` is the person's words. */
  const ask = ({ agentId, text }) => {
    if (current) return Promise.resolve({ outcome: 'oneAtATime', agentId: current.agentId });
    const cid = computerId();
    if (!cid) return Promise.resolve({ outcome: 'failed' });
    const talk = { agentId: String(agentId), runId: null, job: null, stopped: false, over: null };
    current = talk;
    onBusy(true);
    talk.over = talkWith(talk.agentId, text, cid);
    return talk.over;
  };

  /* Ends the talk under way; settles once AlianHub heard of it or couldn't be reached. */
  const stop = async () => {
    if (!current) return false;
    const talk = current;
    talk.stopped = true;
    if (talk.job) await talk.job.stop();
    await talk.over;
    return true;
  };

  /* `words` also drops what was said from the ends still to send; the talks have to end in AlianHub all the same. */
  const forget = ({ words = false } = {}) => {
    kept.clear();
    if (words) ends.all().forEach(({ runId, cid }) => ends.set({ runId, cid, body: NO_ANSWER }));
  };

  return { ask, stop, deliver, forget };
};

module.exports = { KEEP_MS, promptFor, createFreeTalk };
