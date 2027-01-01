/* The team at work as data: reported steps in, agents, connectors and the step bar out. Loaded by the window and by the tests. */
/* global module, require */
((root, factory) => {
  const inNode = typeof module === 'object' && module.exports;
  const api = factory(inNode ? require('./chatText') : root.ChatText);
  if (inNode) module.exports = api;
  else root.TeamView = api;
})(typeof self !== 'undefined' ? self : this, (ChatText) => {
  const MOODS = ['ready', 'reading', 'searching', 'writing', 'checking', 'talking', 'asking', 'asleep', 'happy'];
  const BUSY = new Set(['reading', 'searching', 'writing', 'checking', 'talking']);
  const COLOURS = ['researcher', 'planner', 'writer', 'checker'];
  const RESTS = new Set(['limit', 'offline', 'signedOut']);
  const STAGES = ['given', 'shareOut', 'look', 'write', 'check', 'done'];
  const SAID_MAX = 70;
  const GIVEN_MAX = 60;
  const SLOW_MS = 3 * 60 * 1000;

  const roleColour = (name, index) => {
    const n = String(name || '').toLowerCase();
    if (/research|look|find|scout/.test(n)) return 'researcher';
    if (/plan/.test(n)) return 'planner';
    if (/writ|draft|scribe/.test(n)) return 'writer';
    if (/check|review|test/.test(n)) return 'checker';
    return COLOURS[index % COLOURS.length];
  };

  const baseName = (file) => String(file || '').split(/[\\/]/).filter(Boolean).pop() || '';

  const clip = (text, max) => {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    const first = s.split(/(?<=[.!?])\s/)[0] || s;
    return first.length > max ? `${first.slice(0, max - 1)}…` : first;
  };

  const line = (key, params = {}) => ({ key: `team.line.${key}`, params });

  /* `roster`: [{ key, name, role: 'lead' | 'helper' }], lead first. Before any step the lead reads the job and helpers sleep. Claude Code may start helpers of its own that are in no roster: `helperName` is what those are called. */
  const createTeam = (roster = [], { idle = false, helperName = '' } = {}) => {
    const agents = new Map();
    let helperIndex = 0;
    roster.forEach((member) => {
      const isLead = member.role === 'lead' || member.key === 'lead';
      agents.set(member.key, {
        key: member.key,
        name: member.name || member.key,
        lead: isLead,
        colour: isLead ? 'lead' : roleColour(member.name || member.key, helperIndex++),
        mood: isLead ? 'ready' : (idle ? 'ready' : 'asleep'),
        line: isLead ? line(idle ? 'ready' : 'readingJob') : line(idle ? 'ready' : 'asleep'),
        busy: false,
        flow: null,
      });
    });
    return { agents, helperName, stage: idle ? -1 : 0, title: { key: idle ? 'team.title.ready' : 'team.title.working', params: {} }, ended: null, lastActive: null };
  };

  const agentFor = (team, key) => {
    if (!key) return null;
    if (team.agents.has(key)) return team.agents.get(key);
    if (key === 'lead') return null;
    const helpers = [...team.agents.values()].filter((a) => !a.lead).length;
    const added = { key, name: team.helperName || key, lead: false, colour: roleColour(key, helpers), mood: 'asleep', line: line('asleep'), busy: false, flow: null };
    team.agents.set(key, added);
    return added;
  };

  const leadOf = (team) => [...team.agents.values()].find((a) => a.lead) || null;

  const set = (agent, mood, nextLine, changed) => {
    if (!agent) return;
    agent.mood = mood;
    if (nextLine) agent.line = nextLine;
    changed.add(agent.key);
  };

  const timeWords = (ms) => {
    if (!ms) return '';
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  /* The question's own text without its title again at the start; nothing else is cut. */
  const questionBody = (q) => {
    const text = String((q && q.text) || '');
    const title = String((q && q.title) || '');
    return title && text.startsWith(title) ? text.slice(title.length).trim() : text;
  };

  /* While helpers work and the lead has nothing of its own going on, the lead waits for the one heard from last. */
  const refreshLead = (team, who, changed) => {
    const lead = leadOf(team);
    if (!lead || team.ended || !who || who.lead || !who.busy) return;
    if (BUSY.has(lead.mood) && lead.line.key !== 'team.line.sharing') return;
    set(lead, 'ready', line('waitingFor', { name: who.name }), changed);
  };

  const refreshTitle = (team) => {
    if (team.ended === 'done') team.title = { key: 'team.title.done', params: {} };
    else if (team.ended === 'asleep') team.title = { key: 'team.title.resting', params: {} };
    else if (team.ended) team.title = { key: 'team.title.stopped', params: {} };
    else if ([...team.agents.values()].some((a) => a.mood === 'asking')) team.title = { key: 'team.title.needsYes', params: {} };
    else {
      const active = team.lastActive && team.agents.get(team.lastActive);
      team.title = active && !active.lead && active.busy ? { key: 'team.title.onIt', params: { name: active.name } } : { key: 'team.title.working', params: {} };
    }
  };

  const reach = (team, stage) => { team.stage = Math.max(team.stage, STAGES.indexOf(stage)); };

  /*
   * One parsed step. Answers the keys of the faces that changed and a line movement
   * ({ helper, way: 'out' | 'back' }), or null when the step means nothing on screen.
   */
  const applyStep = (team, step) => {
    if (!step || step.type !== 'step') return null;
    if (team.ended === 'asleep' && !['jobDone', 'jobEnds', 'asleep'].includes(step.kind)) team.ended = null;
    const changed = new Set();
    let flow = null;
    const who = step.agent === 'lead' || !step.agent ? leadOf(team) : agentFor(team, step.agent);
    switch (step.kind) {
      case 'reading':
        set(who, 'reading', step.file ? line('reading', { file: baseName(step.file) }) : line('readingNoFile'), changed);
        reach(team, 'look');
        break;
      case 'searching':
        set(who, 'searching', step.text ? line('searching', { what: clip(step.text, GIVEN_MAX) }) : line('searchingNoWhat'), changed);
        reach(team, 'look');
        break;
      case 'writing':
        set(who, 'writing', step.file ? line('writing', { file: baseName(step.file) }) : line('writingNoFile'), changed);
        reach(team, 'write');
        break;
      case 'working':
        set(who, 'checking', line('alianhub'), changed);
        reach(team, 'check');
        break;
      case 'talking':
        set(who, 'talking', line('talking', { text: clip(ChatText.plain(step.text), SAID_MAX) }), changed);
        break;
      case 'asking':
        set(who, 'asking', line('asking'), changed);
        break;
      case 'helperStarts': {
        const helper = agentFor(team, step.helper);
        if (!helper) return null;
        set(who, 'talking', line('sharing', { name: helper.name }), changed);
        helper.busy = true;
        set(helper, 'ready', step.text ? line('given', { text: clip(step.text, GIVEN_MAX) }) : line('givenNoText'), changed);
        flow = { helper: helper.key, way: 'out' };
        reach(team, 'shareOut');
        break;
      }
      case 'helperDone': {
        if (!who || who.lead) return null;
        who.busy = false;
        set(who, 'happy', line('done'), changed);
        flow = { helper: who.key, way: 'back' };
        reach(team, 'check');
        break;
      }
      case 'asleep':
        team.agents.forEach((agent) => set(agent, 'asleep', agent.lead ? line(step.resetsAt ? 'backAt' : 'asleep', { time: timeWords(step.resetsAt) }) : line('asleep'), changed));
        break;
      case 'jobDone':
        team.ended = 'done';
        team.agents.forEach((agent) => { agent.busy = false; set(agent, 'happy', line(agent.lead ? 'jobDone' : 'done'), changed); });
        reach(team, 'done');
        break;
      case 'jobEnds': {
        const rests = RESTS.has(step.outcome);
        team.ended = rests ? 'asleep' : 'ended';
        team.agents.forEach((agent) => {
          agent.busy = false;
          if (rests) set(agent, 'asleep', agent.lead ? line(step.resetsAt ? 'backAt' : 'asleep', { time: timeWords(step.resetsAt) }) : line('asleep'), changed);
          else if (agent.lead) set(agent, 'ready', line('ended'), changed);
        });
        break;
      }
      default:
        return null;
    }
    if (who && !['jobDone', 'jobEnds', 'asleep'].includes(step.kind)) team.lastActive = step.kind === 'helperStarts' ? step.helper : who.key;
    if (!['helperStarts', 'helperDone', 'jobDone', 'jobEnds', 'asleep'].includes(step.kind)) refreshLead(team, who, changed);
    refreshTitle(team);
    return { changed: [...changed], flow };
  };

  const MOOD_LOOK = {
    ready: { icon: 'point', tone: 'ready' },
    reading: { icon: 'book', tone: 'work' },
    searching: { icon: 'search', tone: 'work' },
    writing: { icon: 'pencil', tone: 'work' },
    checking: { icon: 'checks', tone: 'work' },
    talking: { icon: 'message', tone: 'work' },
    asking: { icon: 'help-circle', tone: 'ask' },
    asleep: { icon: 'zzz', tone: 'rest' },
    happy: { icon: 'check', tone: 'done' },
  };

  /* The connector under the lead runs down past every helper; a helper's dots travel the trunk from the lead to its own elbow, so every piece above it carries them too. */
  const flowSegments = (keys, flows = {}) => {
    const merge = (a, b) => (a === 'out' || b === 'out' ? 'out' : a || b);
    const helpers = keys.map(() => ({ up: null, down: null, elbow: null }));
    let below = null;
    for (let i = keys.length - 1; i >= 0; i -= 1) {
      const own = flows[keys[i]] || null;
      helpers[i].elbow = own;
      helpers[i].down = i === keys.length - 1 ? null : below;
      below = merge(own, below);
      helpers[i].up = below;
    }
    return { lead: below, helpers };
  };

  /* One conversation per team; a job given to one agent keeps its talk under that agent. */
  const talkKey = (team) => {
    if (!team) return '';
    if (team.teamId) return String(team.teamId);
    const roster = Array.isArray(team.roster) ? team.roster : [];
    const lead = roster.find((m) => m.role === 'lead' || m.key === 'lead') || roster[0];
    return lead && lead.agentId ? `agent:${lead.agentId}` : '';
  };

  return { MOODS, MOOD_LOOK, STAGES, SLOW_MS, roleColour, createTeam, applyStep, flowSegments, timeWords, baseName, questionBody, talkKey };
});
