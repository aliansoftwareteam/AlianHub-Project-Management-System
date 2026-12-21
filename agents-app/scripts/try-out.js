/*
 * The first-start try-out job from Node, with the Claude on this PC and its own sign-in:
 *   node agents-app/scripts/try-out.js [--model haiku] [--dir <empty folder>]
 * It uses no AlianHub sign-in and no task. The folder is emptied first, so give it one of its own.
 */
const os = require('os');
const path = require('path');
const { createClaude } = require('../main/claude');
const { startJob } = require('../main/claude/runner');
const { createTryOut } = require('../main/jobs/tryOut');

const argValue = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : null;
};

const main = async () => {
  const dir = path.resolve(argValue('--dir') || path.join(os.tmpdir(), 'alianhub-agents-try-out'));
  const claude = createClaude({ log: (message) => process.stderr.write(`${message}\n`) });
  const tryOut = createTryOut({
    ready: () => claude.ready(),
    startJob,
    dir,
    model: argValue('--model'),
    log: (message) => process.stderr.write(`${message}\n`),
    onStep: (step) => process.stdout.write(`step: ${step.agent || 'lead'} ${step.kind}${step.text ? ` ${step.text}` : ''}${step.file ? ` ${step.file}` : ''}\n`),
  });
  process.stdout.write(`try-out folder: ${dir}\n`);
  const end = await tryOut.start();
  process.stdout.write(`phase: ${end.phase}${end.reason ? ` (${end.reason})` : ''}\n`);
  if (end.answer) process.stdout.write(`answer:\n${end.answer}\n`);
  if (end.reply) process.stdout.write(`reply.txt:\n${end.reply}\n`);
  process.exitCode = end.phase === 'done' ? 0 : 1;
};

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
