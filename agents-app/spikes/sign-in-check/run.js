// Signs the app's own helpers in to a throwaway local server, registers this PC, removes it, and searches the
// app's data folder and log for anything secret. Needs E2E_MONGODB_URL on a disposable database.
//   node spikes/sign-in-check/run.js
const path = require('path');
const { spawn } = require('child_process');
const { startHarness } = require('../../../e2e/support/harness');

(async () => {
    const harness = await startHarness({ name: 'agents-sign-in-check', env: {} });
    try {
        const electron = require(path.join(__dirname, '..', '..', 'node_modules', 'electron'));
        const code = await new Promise((resolve) => {
            const child = spawn(electron, [path.join(__dirname, 'electron-main.js')], {
                stdio: 'inherit', windowsHide: true,
                env: { ...process.env, AH_BASE_URL: harness.state.baseURL, AH_OWNER_EMAIL: harness.state.users.owner.email },
            });
            child.on('close', resolve);
        });
        process.exitCode = code;
    } finally {
        await harness.stop();
    }
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exitCode = 1; });
