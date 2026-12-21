const nodeFs = require('fs');
const path = require('path');
const { createParser, KIND } = require('../claude/parser');

const FIXTURE = path.join(__dirname, '..', '..', 'test-fixtures', 'claude-2.1.353-helpers.jsonl');
const HELPERS = ['Researcher', 'Planner', 'Writer', 'Checker', 'Editor'];

const keyOf = (name) => name.toLowerCase();

/* A recorded job's steps, played once per helper so all six agents move at the same time. */
const probeSteps = ({ file = FIXTURE, fs = nodeFs } = {}) => {
  const parser = createParser();
  const recorded = fs.readFileSync(file, 'utf8').split(/\r?\n/).flatMap((line) => parser.push(line)).filter((e) => e.type === 'step');
  const perHelper = HELPERS.map((name) => {
    const key = keyOf(name);
    return recorded.map((step) => {
      if (step.kind === KIND.HELPER_STARTS) return { ...step, agent: 'lead', helper: key };
      return step.agent === 'lead' ? step : { ...step, agent: key };
    });
  });
  const longest = Math.max(...perHelper.map((list) => list.length));
  const steps = [];
  for (let i = 0; i < longest; i += 1) perHelper.forEach((list) => { if (list[i]) steps.push(list[i]); });
  return steps;
};

const probeTeam = () => ({
  runId: 'fps-probe',
  teamId: null,
  teamName: 'Frame-rate probe',
  note: '',
  roster: [{ key: 'lead', name: 'Lead', role: 'lead' }, ...HELPERS.map((name) => ({ key: keyOf(name), name, role: 'helper' }))],
  left: [],
  atOnce: 5,
});

/*
 * AH_FPS_PROBE=1 only. Sends the team, then one step every AH_FPS_PROBE_MS (20) for
 * AH_FPS_PROBE_SECONDS (20), looping over the recording; the window counts the frames and answers.
 */
const startFpsProbe = ({ send, env = process.env, log = () => {}, timers = { setInterval, clearInterval } }) => {
  const steps = probeSteps({ file: env.AH_FPS_PROBE_FILE || FIXTURE });
  const everyMs = Math.max(1, Number(env.AH_FPS_PROBE_MS) || 20);
  const seconds = Math.max(1, Number(env.AH_FPS_PROBE_SECONDS) || 20);
  const team = probeTeam();
  log(`fps probe: ${steps.length} recorded steps, one every ${everyMs} ms for ${seconds} s`);
  send('agents:probe', { team, seconds });
  let at = 0;
  const startedAt = Date.now();
  const tick = timers.setInterval(() => {
    if (Date.now() - startedAt > seconds * 1000) {
      timers.clearInterval(tick);
      return;
    }
    if (at % steps.length === 0) send('agents:probe', { team, seconds, again: at > 0 });
    send('agents:step', { runId: team.runId, step: { ...steps[at % steps.length], at: Date.now() } });
    at += 1;
  }, everyMs);
  return { stop: () => timers.clearInterval(tick) };
};

module.exports = { FIXTURE, probeSteps, probeTeam, startFpsProbe };
