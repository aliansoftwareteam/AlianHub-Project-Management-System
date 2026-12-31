const nodeFs = require('fs');
const { OUTCOME } = require('../claude/parser');
const { planTeam, teamJobOptions } = require('../claude/team');
const { heldWords } = require('../../renderer/waitView');

const KEEP_MS = 5 * 60 * 1000;
const FAILED_REASON = 'The talk ended without an answer.';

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
 * conversation. One talk at a time.
 */
const createFreeTalk = ({
  api, computerId, ready, startJob, rootFolder, model = () => null, mcpUrlFallback = () => null,
  fs = nodeFs, now = Date.now, keepMs = KEEP_MS, log = () => {},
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

  const end = async (runId, cid, body) => {
    const sent = await api.reportState(runId, cid, body).catch((error) => ({ outcome: 'failed', error }));
    if (sent.outcome !== 'ok') log(`the talk ${runId} did not end in AlianHub (${sent.outcome})`);
  };

  const keepTurn = (runId, cid, body) => api.postTalk(runId, { ...body, computerId: cid })
    .then((sent) => { if (sent.outcome !== 'ok') log(`a talk turn was not kept in AlianHub (${sent.outcome})`); })
    .catch((error) => log(`a talk turn was not kept in AlianHub: ${error.message}`));

  const answerIn = async ({ runId, agent, agentId, text, cid, bin }) => {
    const passes = await api.getPasses(runId, cid);
    const mcpUrl = passes.mcpUrl || mcpUrlFallback();
    if (passes.outcome !== 'ok' || !passes.lead || !passes.lead.token || !mcpUrl) throw new Error(`no pass for the talk (${passes.outcome})`);
    fs.mkdirSync(rootFolder(), { recursive: true });
    const root = realPath(fs, rootFolder());
    keepTurn(runId, cid, { from: 'person', agentId, text });
    const resume = conversationOf(agentId);
    let sessionId = resume;
    const team = planTeam({ passes: [{ ...passes.lead, role: 'lead' }] });
    current.job = startJob({
      bin, cwd: root, root, copiesRoot: root, mcpUrl, model: model(), resume,
      ...teamJobOptions({ team, mcpUrl, rules: passes.rules }),
      prompt: resume ? text : promptFor(agent, text, { filesOff: team.lead.filesOff }),
      log,
      onEvent: (event) => { if (event.type === 'session' && event.sessionId) sessionId = event.sessionId; },
    });
    const done = (await current.job.done) || {};
    const answer = String(done.text || '').trim();
    if (done.sessionId) sessionId = done.sessionId;
    if (done.outcome === OUTCOME.DONE && answer && !current.stopped) {
      if (sessionId) kept.set(agentId, { sessionId, at: now() });
      keepTurn(runId, cid, { from: 'agent', agentId, text: answer.slice(0, 4000) });
      await end(runId, cid, { state: 'done', result: answer });
      return { outcome: 'answered', text: answer, name: agent.name };
    }
    await end(runId, cid, { state: 'failed', reason: FAILED_REASON });
    if (current.stopped) return { outcome: 'stopped', name: agent.name };
    return { outcome: done.outcome === OUTCOME.LIMIT ? 'limit' : 'failed', name: agent.name };
  };

  const converse = async ({ agentId, text, cid, bin }) => {
    const started = await api.startTalk(agentId, cid, text);
    if (started.outcome !== 'ok' || !started.run) {
      if (started.code === 'agent_busy') return { outcome: 'helperBusy' };
      if (started.code === 'agent_off') return { outcome: 'off' };
      if (heldWords(started.code)) return { outcome: 'held', key: heldWords(started.code) };
      return { outcome: 'failed' };
    }
    const runId = String(started.run._id);
    const agent = { name: started.run.agentName || '', ...(started.agent || {}) };
    try {
      return await answerIn({ runId, agent, agentId, text, cid, bin });
    } catch (error) {
      log(`a talk failed: ${error.message}`);
      await end(runId, cid, { state: 'failed', reason: FAILED_REASON });
      return { outcome: 'failed', name: agent.name };
    }
  };

  /* `agentId` is a computer agent of the person that is not in a running job here; `text` is the person's words. */
  const ask = async ({ agentId, text }) => {
    if (current) return { outcome: 'oneAtATime', agentId: current.agentId };
    const cid = computerId();
    if (!cid) return { outcome: 'failed' };
    current = { agentId: String(agentId), job: null, stopped: false };
    try {
      const claude = await ready();
      if (!claude || !claude.ok) return { outcome: 'notReady' };
      return await converse({ agentId: String(agentId), text, cid, bin: claude.bin });
    } catch (error) {
      log(`a talk failed: ${error.message}`);
      return { outcome: 'failed' };
    } finally {
      current = null;
    }
  };

  const stop = async () => {
    if (!current) return false;
    current.stopped = true;
    if (current.job) await current.job.stop();
    return true;
  };

  const busy = () => (current ? current.agentId : null);

  const forget = () => kept.clear();

  return { ask, stop, busy, forget };
};

module.exports = { KEEP_MS, promptFor, createFreeTalk };
