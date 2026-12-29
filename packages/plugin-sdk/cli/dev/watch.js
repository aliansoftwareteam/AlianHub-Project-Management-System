import { watch } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const SETTLE_MS = 100;

const isWatched = (name) => !name.startsWith('.') && name !== 'node_modules';

async function scan(folder, base = '', found = new Map()) {
    const entries = await readdir(join(folder, base), { withFileTypes: true }).catch(() => []);
    for (const entry of entries.filter(({ name }) => isWatched(name))) {
        const path = base ? `${base}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
            await scan(folder, path, found);
        } else {
            const info = await stat(join(folder, path)).catch(() => null);
            if (info) found.set(path, `${info.mtimeMs}:${info.size}`);
        }
    }
    return found;
}

/**
 * Calls `onChange` with the paths that changed, written with "/". A system event is only a hint: Windows also
 * sends one when a file is read, so the folder is compared with how it was.
 */
export async function watchFolder(folder, { onChange, onError }) {
    let before = await scan(folder);
    let timer = null;
    let scanning = Promise.resolve();

    async function compare() {
        const now = await scan(folder);
        const changed = [...new Set([...before.keys(), ...now.keys()])].filter((path) => before.get(path) !== now.get(path));
        before = now;
        if (changed.length) await onChange(changed);
    }

    const watcher = watch(folder, { recursive: true }, (type, name) => {
        if (name && !String(name).split(/[\\/]/).every(isWatched)) return;
        clearTimeout(timer);
        timer = setTimeout(() => { scanning = scanning.then(compare).catch(onError); }, SETTLE_MS);
    });
    watcher.on('error', onError);

    return function close() {
        clearTimeout(timer);
        watcher.close();
        return scanning;
    };
}
