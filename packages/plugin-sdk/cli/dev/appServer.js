import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { KEY_VARIABLE } from '../store.js';

/** Runs the app's own server and starts it again after a change. */
export function createAppServer({ folder, env, out }) {
    const inherited = { ...env };
    delete inherited[KEY_VARIABLE];
    let child = null;

    function start(script) {
        const mine = spawn(process.execPath, [script], { cwd: folder, env: inherited, stdio: ['ignore', 'pipe', 'pipe'] });
        // A dev command that ends after an error must not leave this process holding its port.
        const end = () => mine.kill();
        process.once('exit', end);
        [mine.stdout, mine.stderr].forEach((stream) => createInterface({ input: stream }).on('line', (line) => out(`[server] ${line}`)));
        mine.on('error', (error) => out(`[server] could not start: ${error.message}`));
        mine.on('exit', (code) => {
            process.off('exit', end);
            if (child === mine) out(`[server] stopped with code ${code}. It starts again when a file changes.`);
        });
        child = mine;
    }

    async function stop() {
        const running = child;
        child = null;
        if (!running?.pid || running.exitCode !== null || running.signalCode !== null) return;
        const exited = once(running, 'exit');
        running.kill();
        await exited;
    }

    return {
        async run(script) {
            await stop();
            if (script) start(script);
        },
        stop,
    };
}
