const strings = require('../../locales/en.json');
const TeamView = require('../../renderer/teamView');
const { KIND } = require('../claude/parser');

const TEXT_MAX = 4000;
const SERVER_TEXT_MAX = 4000;
const ENTRIES_KEPT = 150;
const FREE_WORDS = Object.freeze({
  helperBusy: 'talk.app.freeBusy', off: 'talk.app.freeOff', notReady: 'talk.app.freeNotReady',
  limit: 'talk.app.freeLimit', stopped: 'talk.app.freeStopped', oneAtATime: 'talk.app.freeOneAtATime',
});

const fill = (text, params = {}) => String(text || '').replace(/\{(\w+)\}/g, (match, name) => (params[name] === undefined ? match : String(params[name])));

const lookup = (words, key) => String(key).split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), words);

const normalise = (text) => String(text || '').toLowerCase().replace(/[’']/g, "'").replace(/[?!.\s]+$/g, '').replace(/\s+/g, ' ').trim();

/* "What's everyone doing?" and "Pause" typed in any of the listed ways are answered by the app itself. */
const commandOf = (text, words = strings) => {
  const said = normalise(text);
  const commands = (words.talk && words.talk.commands) || {};
  return Object.keys(commands).find((name) => (commands[name] || []).some((phrase) => normalise(phrase) === said)) || null;
};

/* While a job runs, the tray's words go to it, with a team or on its own; only with no job do they give the chosen team a new one. */
const askTeamId = (chosen, jobs = {}) => {
  const team = jobs.team && jobs.team.runId && jobs.team.runId === jobs.runId ? jobs.team : null;
  if (team) return team.teamId ? String(team.teamId) : null;
  return chosen || null;
};

const passOnText = (member, text) => `The person asks you to pass this on to your helper "${member.key}" (${member.name}) at its next step, and to use it in the result: ${text}`;
const stoppedText = (member) => `The person stopped your helper "${member.key}" (${member.name}). Decide how to go on: give its part to another helper, do it yourself, or ask the person. Say in one line what you chose.`;
const changeText = (words) => `The person answered your question with "Change it". Their words: ${words}\nMake a new version that follows them and ask again. The earlier version can no longer be approved.`;

/*
 * The "Talk to your team" panel (F10) as main-process state, so the window, the tray window and
 * pop-ups all use it. `jobs` is the job loop; `freeTalk` (./freeTalk) answers a helper that is not in the running job;
 * `onChange(snapshot)` is called after every change.
 */
const createTalk = ({
  jobs, api, computerId = () => null, giveTeamJob = null, closeUp = null, freeTalk = null, words = strings,
  now = Date.now, onChange = () => {}, log = () => {},
}) => {
  let runId = null;
  let entries = [];
  let awaiting = null;
  let queue = [];
  let counter = 0;
  let asking = null;
  let freeWork = Promise.resolve();

  const t = (key, params) => fill(lookup(words, key), params);

  const snapshot = () => ({ runId, entries: entries.slice(), awaitingReply: Boolean(awaiting), queued: queue.length, asking: asking ? { ...asking } : null });

  const changed = () => {
    try { onChange(snapshot()); } catch (error) { log(`a talk handler failed: ${error.message}`); }
  };

  const add = (entry) => {
    counter += 1;
    const full = { id: `${now()}-${counter}`, at: now(), ...entry };
    entries.push(full);
    if (entries.length > ENTRIES_KEPT) entries.splice(0, entries.length - ENTRIES_KEPT);
    return full;
  };

  const app = (key, params = {}) => add({ from: 'app', key, params, text: t(key, params) });

  const jobTeam = () => {
    const status = jobs.status();
    const team = status && status.team;
    return status && status.runId && team && team.runId === status.runId ? team : null;
  };

  const roster = () => (jobTeam() && Array.isArray(jobTeam().roster) ? jobTeam().roster : []);
  const leadOf = () => roster().find((m) => m.role === 'lead' || m.key === 'lead') || null;
  const memberById = (agentId) => roster().find((m) => agentId && String(m.agentId) === String(agentId)) || null;
  const memberByKey = (key) => roster().find((m) => m.key === key) || null;

  const follow = () => {
    const status = jobs.status();
    if (status.runId && status.runId !== runId) {
      runId = status.runId;
      entries = entries.filter((e) => e.from === 'app' || e.free);
      awaiting = null;
      queue = [];
    }
  };

  const post = (body) => {
    if (!runId || !api || !api.postTalk) return;
    api.postTalk(runId, { ...body, computerId: computerId() || undefined })
      .then((sent) => { if (sent.outcome !== 'ok') log(`a talk turn was not kept in AlianHub (${sent.outcome})`); })
      .catch((error) => log(`a talk turn was not kept in AlianHub: ${error.message}`));
  };

  const deliver = (text) => {
    if (jobs.say(text)) return 'sent';
    queue.push(text);
    return 'queued';
  };

  const flush = () => {
    if (!queue.length || jobs.runningId() !== runId) return;
    while (queue.length && jobs.say(queue[0])) queue.shift();
  };

  const lineWords = (line) => t(line.key, line.params);

  /* Read from the job's own journal with the team screen's rules; no Claude involved. */
  const everyoneText = () => {
    const status = jobs.status();
    const team = jobTeam();
    if (status.paused) return t('talk.app.allPaused');
    if (!team) return t('talk.app.nobody');
    if (status.phase === 'resting') return t('talk.app.resting');
    const view = TeamView.createTeam(team.roster || []);
    ((jobs.steps() || {}).steps || []).forEach((step) => TeamView.applyStep(view, step));
    return [...view.agents.values()].map((agent) => t('talk.app.everyoneLine', { name: agent.name, line: lineWords(agent.line) })).join('\n');
  };

  const answerCommand = async (command) => {
    if (command === 'everyone') {
      add({ from: 'app', key: 'talk.app.everyone', params: {}, text: everyoneText() });
      return { outcome: 'answered' };
    }
    if (command === 'pause') {
      if (jobs.paused()) {
        app('talk.app.allPaused');
        return { outcome: 'answered' };
      }
      await jobs.pause();
      app('talk.app.paused');
      return { outcome: 'answered' };
    }
    return { outcome: 'unknown' };
  };

  /* The helper answers as itself in its own short conversation; the panel shows the answer when it comes. */
  const askFree = (agentId, name, said) => {
    if (asking) {
      app(FREE_WORDS.oneAtATime, { name: asking.name });
      changed();
      return { outcome: 'oneAtATime' };
    }
    asking = { agentId, name };
    changed();
    freeWork = freeTalk.ask({ agentId, text: said })
      .catch((error) => ({ outcome: 'failed', error }))
      .then((answer) => {
        asking = null;
        const who = answer.name || name;
        if (answer.outcome === 'answered') add({ from: 'agent', free: true, reply: true, agentId, agentKey: agentId, agentName: who, text: answer.text });
        else add({ from: 'app', free: true, key: FREE_WORDS[answer.outcome] || 'talk.app.freeFailed', params: { name: who }, text: t(FREE_WORDS[answer.outcome] || 'talk.app.freeFailed', { name: who }) });
        changed();
        return answer;
      });
    return { outcome: 'asking' };
  };

  /* A quick button: the app's own answers, or "Make it shorter" sent like typed words. */
  const quick = async (kind, { to = 'lead', teamId = null, name = '' } = {}) => {
    follow();
    if (kind === 'shorter') return send({ to, teamId, name, text: t('talk.quick.shorter') });
    const outcome = await answerCommand(kind);
    changed();
    return outcome;
  };

  /* `to` is 'lead' or a helper's agentId; `teamId` names the team on screen when there is no job. */
  const send = async ({ to = 'lead', text, teamId = null, name = '' } = {}) => {
    follow();
    const said = String(text || '').trim();
    if (!said) return { outcome: 'empty' };
    if (said.length > TEXT_MAX) return { outcome: 'tooLong' };
    const command = commandOf(said, words);
    const team = jobTeam();
    const ofThisTeam = team && (!teamId || String(team.teamId || '') === String(teamId));
    const target = to === 'lead' ? (ofThisTeam ? leadOf() : null) : (ofThisTeam ? memberById(to) : null);
    const toName = (target && target.name) || name || (to === 'lead' ? t('talk.lead') : '');
    const free = Boolean(freeTalk) && to !== 'lead' && !target && !command;
    add({ from: 'person', to: { agentId: to === 'lead' ? (target && target.agentId) || null : to, name: toName, lead: to === 'lead' || Boolean(target && target.role === 'lead') }, text: said, ...(free ? { free } : {}) });

    if (command) {
      const answered = await answerCommand(command);
      changed();
      return answered;
    }

    if (to === 'lead' || (target && target.role === 'lead')) {
      if (ofThisTeam) {
        post({ from: 'person', agentId: target && target.agentId, text: said });
        const how = deliver(said);
        awaiting = { at: now(), by: 'lead' };
        if (how === 'queued') app('talk.app.queued');
        changed();
        return { outcome: how };
      }
      if (teamId && giveTeamJob) {
        const given = await giveTeamJob(teamId, said);
        app(given && given.outcome === 'ok' ? 'talk.app.given' : 'talk.app.giveFailed');
        changed();
        return { outcome: given && given.outcome === 'ok' ? 'given' : 'failed' };
      }
      app('talk.app.noJob');
      changed();
      return { outcome: 'noJob' };
    }

    if (target && target.role === 'helper') {
      post({ from: 'person', agentId: target.agentId, text: said });
      const how = deliver(passOnText(target, said));
      awaiting = { at: now(), by: 'lead' };
      app('talk.app.passOn', { name: target.name });
      changed();
      return { outcome: 'passOn', delivered: how };
    }

    if (free) return askFree(String(to), toName, said);

    app('talk.app.notYet', { name: toName });
    changed();
    return { outcome: 'notYet' };
  };

  /* Words from "Change it" go to the agent that asked: the lead itself, or a helper through the lead. */
  const relay = ({ runId: forRun, agentId, words: said, name = '' }) => {
    follow();
    const text = String(said || '').trim();
    if (!text) return 'empty';
    if (!forRun || forRun !== runId || !jobTeam()) {
      app('talk.app.changeLost');
      changed();
      return 'ended';
    }
    const member = memberById(agentId);
    const asker = member && member.role === 'helper' ? member : leadOf();
    const how = member && member.role === 'helper' ? deliver(passOnText(member, changeText(text))) : deliver(changeText(text));
    post({ from: 'person', agentId: asker && asker.agentId, text });
    app('talk.app.changeSent', { name: (asker && asker.name) || name || t('talk.lead') });
    changed();
    return how;
  };

  /* Stop one helper alone (F9.2); the lead is told and decides how to go on. */
  const stopAgent = (key) => {
    follow();
    const member = memberByKey(key);
    const taskId = closeUp ? closeUp.taskIdOf(key) : null;
    if (!member || member.role === 'lead' || !taskId || !jobs.stopTask(taskId)) {
      app('talk.app.stopFailed', { name: (member && member.name) || key });
      changed();
      return { outcome: 'failed' };
    }
    if (closeUp) closeUp.markStopped(key);
    deliver(stoppedText(member));
    awaiting = { at: now(), by: 'lead' };
    app('talk.app.stopped', { name: member.name });
    changed();
    return { outcome: 'stopped' };
  };

  /* Each reported step: the lead's first words after a message are its answer; other words are shown as they come. */
  const step = (event, forRun) => {
    follow();
    if (forRun && forRun !== runId) return;
    flush();
    if (!event || event.type !== 'step' || event.kind !== KIND.TALKING || !event.text) return;
    const member = event.agent === 'lead' || !event.agent ? leadOf() : memberByKey(event.agent);
    const entry = add({ from: 'agent', agentKey: event.agent || 'lead', agentName: (member && member.name) || event.agent || '', text: String(event.text) });
    if (awaiting && (event.agent || 'lead') === 'lead') {
      entry.reply = true;
      awaiting = null;
      post({ from: 'agent', agentId: member && member.agentId, text: entry.text.slice(0, SERVER_TEXT_MAX) });
    }
    changed();
  };

  const clear = () => {
    runId = null;
    entries = [];
    awaiting = null;
    queue = [];
    changed();
  };

  const freeSettled = () => freeWork;

  return { send, quick, relay, stopAgent, step, everyoneText, snapshot, clear, freeSettled };
};

module.exports = { TEXT_MAX, commandOf, askTeamId, createTalk };
