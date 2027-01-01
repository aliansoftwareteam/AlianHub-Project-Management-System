const strings = require('../../locales/en.json');
const TeamView = require('../../renderer/teamView');
const { giveWords } = require('../../renderer/waitView');
const { KIND } = require('../claude/parser');
const { createConversations } = require('./conversations');

const TEXT_MAX = 4000;
const SERVER_TEXT_MAX = 4000;
const NOTE_MAX = 300;
const MEMORY_TURNS = 10;
const MEMORY_TURN_MAX = 1500;
const MEMORY_MAX = 6000;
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

const sameNote = (text, note) => Boolean(note) && String(text || '').trim().slice(0, NOTE_MAX) === String(note).trim().slice(0, NOTE_MAX);

const runIdOf = (given) => {
  const run = given && given.data && given.data.run;
  return run ? String(run._id || run.id || '') || null : null;
};

/* Claude Code may start helpers of its own, which are in no roster and have only a technical name. */
const nameIn = (team, key, words = strings) => {
  const member = ((team && team.roster) || []).find((m) => m.key === key);
  return (member && member.name) || lookup(words, key === 'lead' ? 'talk.lead' : 'team.extraHelper');
};

const clipTurn = (text) => {
  const said = String(text || '').trim();
  return said.length > MEMORY_TURN_MAX ? `${said.slice(0, MEMORY_TURN_MAX - 1)}…` : said;
};

/*
 * The "Talk to your team" panel as main-process state, so the window, the tray window and
 * pop-ups all use it. Each team has one conversation (`conversations`, ./conversations), kept across
 * jobs and restarts. `jobs` is the job loop; `freeTalk` (./freeTalk) answers a helper that is not in
 * the running job; `onChange(snapshot)` is called after every change with the conversation that changed.
 */
const createTalk = ({
  jobs, api, computerId = () => null, giveTeamJob = null, closeUp = null, freeTalk = null, words = strings,
  conversations = createConversations(), now = Date.now, onChange = () => {}, log = () => {},
}) => {
  let runId = null;
  let awaiting = null;
  let queue = [];
  let counter = 0;
  let asking = null;
  let lastKey = '';
  let freeWork = Promise.resolve();

  const t = (key, params) => fill(lookup(words, key), params);

  const jobTeam = () => {
    const status = jobs.status();
    const team = status && status.team;
    return status && status.runId && team && team.runId === status.runId ? team : null;
  };

  const jobKey = () => TeamView.talkKey(jobTeam());
  const keyFor = (teamId) => (teamId ? String(teamId) : jobKey());

  const snapshot = (key = lastKey) => ({
    runId, jobKey: jobKey(), key: String(key), entries: conversations.entries(key).slice(),
    awaitingReply: Boolean(awaiting), queued: queue.length, asking: asking ? { ...asking } : null,
  });

  const changed = (key = lastKey, extra = {}) => {
    try { onChange({ ...snapshot(key), ...extra }); } catch (error) { log(`a talk handler failed: ${error.message}`); }
  };

  const make = (entry, at = now()) => {
    counter += 1;
    return { id: `${now()}-${counter}`, at, ...entry };
  };

  const add = (key, entry) => {
    lastKey = String(key);
    return conversations.add(lastKey, make(entry));
  };

  const app = (key, wordsKey, params = {}) => add(key, { from: 'app', key: wordsKey, params, text: t(wordsKey, params) });

  const jobLine = (forRun, what = '') => ({ from: 'job', runId: forRun, what: String(what || '').trim().slice(0, NOTE_MAX) });
  const markedIn = (key, forRun) => conversations.entries(key).some((e) => e.from === 'job' && e.runId === forRun);

  /* A thin line where each job starts; a job given from this talk puts it above the message that gave it. */
  const markStart = () => {
    const team = jobTeam();
    const key = TeamView.talkKey(team);
    if (!team || !key || markedIn(key, runId)) return;
    const asked = [...conversations.entries(key)].reverse().find((e) => e.from === 'person' && e.gives && !e.runId && sameNote(e.text, team.note));
    if (asked) {
      asked.runId = runId;
      conversations.insertBefore(key, asked, make(jobLine(runId), asked.at));
    } else add(key, jobLine(runId, team.taskName || team.note));
    changed(key);
  };

  const markGiven = (key, person, givenRun) => {
    if (!givenRun || person.runId) return;
    person.runId = givenRun;
    if (!markedIn(key, givenRun)) conversations.insertBefore(key, person, make(jobLine(givenRun), person.at));
  };

  const roster = () => (jobTeam() && Array.isArray(jobTeam().roster) ? jobTeam().roster : []);
  const leadOf = () => roster().find((m) => m.role === 'lead' || m.key === 'lead') || null;
  const memberById = (agentId) => roster().find((m) => agentId && String(m.agentId) === String(agentId)) || null;
  const memberByKey = (key) => roster().find((m) => m.key === key) || null;

  const follow = () => {
    const status = jobs.status();
    if (status.runId && status.runId !== runId) {
      runId = status.runId;
      awaiting = null;
      queue = [];
      markStart();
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
    const view = TeamView.createTeam(team.roster || [], { helperName: t('team.extraHelper') });
    ((jobs.steps() || {}).steps || []).forEach((step) => TeamView.applyStep(view, step));
    return [...view.agents.values()].map((agent) => t('talk.app.everyoneLine', { name: agent.name, line: lineWords(agent.line) })).join('\n');
  };

  const answerCommand = async (command, key) => {
    if (command === 'everyone') {
      add(key, { from: 'app', key: 'talk.app.everyone', params: {}, text: everyoneText() });
      return { outcome: 'answered' };
    }
    if (command === 'pause') {
      if (jobs.paused()) {
        app(key, 'talk.app.allPaused');
        return { outcome: 'answered' };
      }
      await jobs.pause();
      app(key, 'talk.app.paused');
      return { outcome: 'answered' };
    }
    return { outcome: 'unknown' };
  };

  /* The helper answers as itself in its own short conversation; the panel shows the answer when it comes. */
  const askFree = (agentId, name, said, key) => {
    if (asking) {
      app(key, FREE_WORDS.oneAtATime, { name: asking.name });
      changed(key);
      return { outcome: 'oneAtATime' };
    }
    asking = { agentId, name, key };
    changed(key);
    freeWork = freeTalk.ask({ agentId, text: said })
      .catch((error) => ({ outcome: 'failed', error }))
      .then((answer) => {
        asking = null;
        const who = answer.name || name;
        if (answer.outcome === 'answered') add(key, { from: 'agent', free: true, reply: true, agentId, agentKey: agentId, agentName: who, text: answer.text });
        else {
          const why = answer.key || FREE_WORDS[answer.outcome] || 'talk.app.freeFailed';
          add(key, { from: 'app', free: true, key: why, params: { name: who }, text: t(why, { name: who }) });
        }
        changed(key);
        return answer;
      });
    return { outcome: 'asking' };
  };

  /* A quick button: the app's own answers, or "Make it shorter" sent like typed words. */
  const quick = async (kind, { to = 'lead', teamId = null, name = '' } = {}) => {
    follow();
    if (kind === 'shorter') return send({ to, teamId, name, text: t('talk.quick.shorter') });
    const key = keyFor(teamId);
    const outcome = await answerCommand(kind, key);
    changed(key);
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
    const key = keyFor(teamId) || (to !== 'lead' ? `agent:${to}` : '');
    const person = add(key, { from: 'person', to: { agentId: to === 'lead' ? (target && target.agentId) || null : to, name: toName, lead: to === 'lead' || Boolean(target && target.role === 'lead') }, text: said, ...(free ? { free } : {}) });

    if (command) {
      const answered = await answerCommand(command, key);
      changed(key);
      return answered;
    }

    if (to === 'lead' || (target && target.role === 'lead')) {
      if (ofThisTeam) {
        post({ from: 'person', agentId: target && target.agentId, text: said });
        const how = deliver(said);
        awaiting = { at: now(), by: 'lead' };
        if (how === 'queued') app(key, 'talk.app.queued');
        changed(key);
        return { outcome: how };
      }
      if (teamId && giveTeamJob) {
        person.gives = true;
        const given = await giveTeamJob(teamId, said);
        const ok = Boolean(given && given.outcome === 'ok');
        if (ok) markGiven(key, person, runIdOf(given));
        else delete person.gives;
        conversations.touch();
        const why = giveWords(given && given.code);
        app(key, ok ? 'talk.app.given' : why || 'talk.app.giveFailed');
        changed(key);
        return { outcome: ok ? 'given' : 'failed', ...(why ? { key: why } : {}) };
      }
      app(key, 'talk.app.noJob');
      changed(key);
      return { outcome: 'noJob' };
    }

    if (target && target.role === 'helper') {
      post({ from: 'person', agentId: target.agentId, text: said });
      const how = deliver(passOnText(target, said));
      awaiting = { at: now(), by: 'lead' };
      app(key, 'talk.app.passOn', { name: target.name });
      changed(key);
      return { outcome: 'passOn', delivered: how };
    }

    if (free) return askFree(String(to), toName, said, key);

    app(key, 'talk.app.notYet', { name: toName });
    changed(key);
    return { outcome: 'notYet' };
  };

  /* Words from "Change it" go to the agent that asked: the lead itself, or a helper through the lead. */
  const relay = ({ runId: forRun, agentId, words: said, name = '' }) => {
    follow();
    const text = String(said || '').trim();
    if (!text) return 'empty';
    const key = jobKey();
    if (!forRun || forRun !== runId || !jobTeam()) {
      app(key, 'talk.app.changeLost');
      changed(key);
      return 'ended';
    }
    const member = memberById(agentId);
    const asker = member && member.role === 'helper' ? member : leadOf();
    const how = member && member.role === 'helper' ? deliver(passOnText(member, changeText(text))) : deliver(changeText(text));
    post({ from: 'person', agentId: asker && asker.agentId, text });
    app(key, 'talk.app.changeSent', { name: (asker && asker.name) || name || t('talk.lead') });
    changed(key);
    return how;
  };

  /* Stop one helper alone; the lead is told and decides how to go on. */
  const stopAgent = (key) => {
    follow();
    const member = memberByKey(key);
    const taskId = closeUp ? closeUp.taskIdOf(key) : null;
    const talkKey = jobKey();
    if (!member || member.role === 'lead' || !taskId || !jobs.stopTask(taskId)) {
      app(talkKey, 'talk.app.stopFailed', { name: nameIn(jobs.status().team, key, words) });
      changed(talkKey);
      return { outcome: 'failed' };
    }
    if (closeUp) closeUp.markStopped(key);
    deliver(stoppedText(member));
    awaiting = { at: now(), by: 'lead' };
    app(talkKey, 'talk.app.stopped', { name: member.name });
    changed(talkKey);
    return { outcome: 'stopped' };
  };

  /* Each reported step: the lead's first words after a message are its answer; other words are shown as they come. */
  const step = (event, forRun) => {
    follow();
    if (forRun && forRun !== runId) return;
    flush();
    if (!event || event.type !== 'step' || event.kind !== KIND.TALKING || !event.text) return;
    const member = event.agent === 'lead' || !event.agent ? leadOf() : memberByKey(event.agent);
    const key = jobKey();
    const entry = add(key, { from: 'agent', agentKey: event.agent || 'lead', agentName: nameIn(jobs.status().team, event.agent || 'lead', words), text: String(event.text) });
    if (awaiting && (event.agent || 'lead') === 'lead') {
      entry.reply = true;
      awaiting = null;
      post({ from: 'agent', agentId: member && member.agentId, text: entry.text.slice(0, SERVER_TEXT_MAX) });
    }
    changed(key);
  };

  const speaker = (entry, run) => {
    if (entry.from === 'person') return entry.to && entry.to.name && entry.to.lead === false ? `The person (to ${entry.to.name})` : 'The person';
    const name = entry.agentName || 'An agent';
    return run.agentName && name === run.agentName ? `${name} (you)` : name;
  };

  /*
   * The last turns of the team's talk before the message that gave a job, for the job's own
   * instructions, so "make it shorter" means something. A job for a task gets none.
   */
  const memoryFor = (run, team = null) => {
    if (!run || run.taskId) return [];
    const key = TeamView.talkKey(team) || (run.teamId ? String(run.teamId) : '');
    if (!key) return [];
    const list = conversations.entries(key);
    const id = String(run._id || run.id || '');
    let end = id ? list.findIndex((e) => e.from === 'person' && e.runId === id) : -1;
    if (end < 0) {
      const asked = [...list].reverse().find((e) => e.from === 'person' && e.gives && !e.runId && sameNote(e.text, run.note));
      end = asked ? list.indexOf(asked) : list.length;
    }
    const turns = list.slice(0, end)
      .filter((e) => (e.from === 'person' || e.from === 'agent') && typeof e.text === 'string' && e.text.trim())
      .slice(-MEMORY_TURNS)
      .map((e) => `${speaker(e, run)}: ${clipTurn(e.text).replace(/\n/g, '\n  ')}`);
    while (turns.length > 1 && turns.join('\n').length > MEMORY_MAX) turns.shift();
    return turns;
  };

  /* A plain sign out keeps the talk on this PC, like the recordings; `forget` deletes it. */
  const clear = ({ forget = false } = {}) => {
    runId = null;
    awaiting = null;
    queue = [];
    if (forget) conversations.deleteAll();
    changed('', { cleared: true });
  };

  const prune = () => conversations.prune().forEach((key) => changed(key));

  const freeSettled = () => freeWork;

  return { send, quick, relay, stopAgent, step, snapshot, memoryFor, clear, prune, flush: () => conversations.flush(), freeSettled };
};

module.exports = { TEXT_MAX, MEMORY_TURNS, MEMORY_TURN_MAX, MEMORY_MAX, commandOf, askTeamId, nameIn, createTalk };
