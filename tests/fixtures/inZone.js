const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');

/* Runs `script` on a server in another time zone and answers what it returns. Node fixes its zone before a test file
 * loads, so it takes a process of its own: `script` sees nothing of the test, and requires from the repository root. */
module.exports = (zone, script) => JSON.parse(execFileSync(
    process.execPath,
    ['-e', `(${script})().then((answer) => { process.stdout.write(JSON.stringify(answer)); process.exit(0); });`],
    { cwd: ROOT, env: { ...process.env, TZ: zone }, encoding: 'utf8' },
));
