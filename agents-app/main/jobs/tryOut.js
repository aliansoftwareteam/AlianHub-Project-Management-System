const nodeFs = require('fs');
const path = require('path');
const strings = require('../../locales/en.json');
const { OUTCOME } = require('../claude/parser');

const SAMPLE_FILE = 'note-from-a-made-up-client.txt';
const REPLY_FILE = 'reply.txt';
const REPLY_MAX = 4000;
const STEPS_MAX = 200;

const promptFor = () => [
  `Read the file "${SAMPLE_FILE}" in the current folder. It is a sample note from a made-up client, for a try-out.`,
  `Write a short, friendly reply to it in a new file "${REPLY_FILE}" in the current folder.`,
  'Work only with the files in the current folder. End with the reply in plain words.',
].join('\n');

/*
 * The first-start try-out (F17.2): Claude works on sample text in a folder of its own, with no
 * AlianHub pass and no task, so nothing real can change. `startJob` is claude/runner's. `rules` answers the
 * workspace's master rules as an agent reads them, or '' when there are none or the person is not signed in.
 */
const createTryOut = ({
  ready, startJob, dir, rules = async () => '', words = strings.tryOut, fs = nodeFs,
  onStep = () => {}, onChange = () => {}, log = () => {},
}) => {
  let state = { phase: 'idle', steps: [], answer: '', reply: '', reason: null, folder: dir };
  let job = null;
  let stopped = false;

  const set = (patch) => {
    state = { ...state, ...patch };
    try { onChange(snapshot()); } catch (error) { log(`a try-out handler failed: ${error.message}`); }
  };

  const snapshot = () => ({ ...state, steps: state.steps.slice() });

  const readReply = () => {
    try {
      return fs.readFileSync(path.join(dir, REPLY_FILE), 'utf8').slice(0, REPLY_MAX);
    } catch {
      return '';
    }
  };

  const prepare = () => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, SAMPLE_FILE), String(words.sampleText), 'utf8');
  };

  const start = async () => {
    if (state.phase === 'working') return snapshot();
    stopped = false;
    set({ phase: 'working', steps: [], answer: '', reply: '', reason: null });
    const claude = await ready();
    if (!stopped && (!claude || !claude.ok)) {
      set({ phase: 'failed', reason: 'notReady' });
      return snapshot();
    }
    const instructions = stopped ? '' : await Promise.resolve().then(rules).catch((error) => {
      log(`the master rules could not be read for the try-out: ${error.message}`);
      return '';
    });
    if (stopped) {
      set({ phase: 'idle' });
      return snapshot();
    }
    try {
      prepare();
      job = startJob({
        bin: claude.bin, cwd: dir, root: dir, copiesRoot: dir, instructions: typeof instructions === 'string' ? instructions : '', prompt: promptFor(), log,
        onEvent: (event) => {
          if (event.type !== 'step') return;
          const step = { ...event, at: Date.now() };
          state.steps = [...state.steps, step].slice(-STEPS_MAX);
          try { onStep(step); } catch (error) { log(`a try-out step handler failed: ${error.message}`); }
        },
      });
    } catch (error) {
      log(`the try-out could not start: ${error.message}`);
      job = null;
      set({ phase: 'failed', reason: 'start' });
      return snapshot();
    }
    const end = await job.done;
    job = null;
    if (stopped) set({ phase: 'idle' });
    else if (end.outcome === OUTCOME.DONE && String(end.text || '').trim()) set({ phase: 'done', answer: String(end.text).trim().slice(0, REPLY_MAX), reply: readReply() });
    else set({ phase: 'failed', reason: end.outcome === OUTCOME.LIMIT ? 'limit' : 'claude' });
    return snapshot();
  };

  const stop = async () => {
    stopped = true;
    if (job) await job.stop();
  };

  return { start, stop, snapshot };
};

module.exports = { SAMPLE_FILE, REPLY_FILE, promptFor, createTryOut };
