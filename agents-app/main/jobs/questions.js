const { heldWords } = require('../../renderer/waitView');

const WORDS_MAX = 2000;
const CLOSED_HERE = new Set(['ok', 'taken', 'gone']);

const valid = (q) => q && typeof q === 'object' && typeof q.proposalId === 'string' && q.proposalId;

/*
 * "What needs you" (F11) as main-process state: the pending questions of this PC's jobs, oldest
 * first, kept the same as AlianHub's Inbox through `proposal.changed` notes. Nothing here has a
 * timer: a question stays open until the person answers it, here or in the Inbox.
 */
const createQuestions = ({ api, computerId, relay = () => 'ended', onChange = () => {}, log = () => {} }) => {
  let phase = 'idle';
  let list = [];
  const changedHere = new Set();

  const snapshot = () => ({ phase, list: list.slice(), count: list.length });

  const changed = () => {
    try { onChange(snapshot()); } catch (error) { log(`a questions handler failed: ${error.message}`); }
  };

  const drop = (proposalId) => {
    const before = list.length;
    list = list.filter((q) => q.proposalId !== proposalId);
    if (list.length !== before) changed();
  };

  const refresh = async () => {
    const cid = computerId();
    if (!cid) return snapshot();
    if (!list.length) {
      phase = 'loading';
      changed();
    }
    const listed = await api.listQuestions(cid);
    if (listed.outcome === 'ok') {
      phase = 'ok';
      list = listed.questions.filter(valid);
    } else {
      log(`listing questions failed (${listed.outcome})`);
      phase = 'failed';
    }
    changed();
    return snapshot();
  };

  /* Yes or No. Answered, changed or closed elsewhere first: it leaves the list all the same. */
  const answer = async (proposalId, yes) => {
    if (!list.some((q) => q.proposalId === proposalId)) return { outcome: 'gone' };
    const answered = await api.answerProposal(proposalId, yes === true);
    if (CLOSED_HERE.has(answered.outcome)) drop(proposalId);
    return { outcome: answered.outcome };
  };

  /* "Change it": the old question closes for good. A running job gets the words; for an ended one the server queues a new job. */
  const change = async (proposalId, words) => {
    const said = String(words || '').trim();
    if (!said || said.length > WORDS_MAX) return { outcome: 'refused', code: 'words' };
    const asked = list.find((q) => q.proposalId === proposalId);
    if (!asked) return { outcome: 'gone' };
    changedHere.add(proposalId);
    const sent = await api.changeProposal(proposalId, said);
    if (sent.outcome !== 'ok') {
      changedHere.delete(proposalId);
      if (heldWords(sent.code)) return { outcome: 'held', key: heldWords(sent.code) };
      if (sent.outcome === 'taken' || sent.outcome === 'gone') drop(proposalId);
      return { outcome: sent.outcome, code: sent.code };
    }
    drop(proposalId);
    if (sent.data && sent.data.queued === true) return { outcome: 'ok', queued: true, runId: sent.data.runId || null };
    const relayed = await relay({ runId: asked.runId, agentId: asked.agentId, words: said, name: asked.agentName });
    return { outcome: 'ok', relayed };
  };

  const note = (kind, payload = {}) => {
    const proposalId = payload.proposalId ? String(payload.proposalId) : '';
    if (kind === 'connected') return refresh();
    if (!proposalId) return undefined;
    if (kind === 'proposal.changed') {
      if (payload.status && payload.status !== 'pending') return drop(proposalId);
      if (!list.some((q) => q.proposalId === proposalId)) return refresh();
      return undefined;
    }
    if (kind === 'proposal.change') {
      drop(proposalId);
      if (changedHere.has(proposalId)) return undefined;
      changedHere.add(proposalId);
      return relay({ runId: payload.runId ? String(payload.runId) : null, agentId: payload.agentId ? String(payload.agentId) : null, words: payload.words });
    }
    return undefined;
  };

  const clear = () => {
    phase = 'idle';
    list = [];
    changedHere.clear();
    changed();
  };

  return { refresh, answer, change, note, clear, snapshot, list: () => list.slice(), count: () => list.length };
};

module.exports = { WORDS_MAX, createQuestions };
