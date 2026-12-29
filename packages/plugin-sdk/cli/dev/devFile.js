import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { addressesOf } from '../../src/storeRules.js';
import { CliError } from '../errors.js';
import { readJson } from '../manifestFile.js';

export const DEV_FILE = 'alianhub.dev.json';
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const KNOWN_KEYS = ['map', 'server', 'config'];

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isWeb = (value) => typeof value === 'string' && /^https?:\/\//i.test(value) && URL.canParse(value);
const problem = (message) => new CliError(`${DEV_FILE}: ${message}`);

/** True for `folder` itself and everything below it that has no name starting with a dot. */
export function isShown(folder, path) {
    const inside = relative(folder, path);
    return !isAbsolute(inside) && inside.split(sep).every((name) => !name.startsWith('.'));
}

async function pathInside(folder, value, what) {
    if (typeof value !== 'string' || !value) throw problem(`${what} must be a path in this folder`);
    const path = await realpath(resolve(folder, value)).catch(() => null);
    if (!path) throw problem(`${what} names "${value}", which does not exist`);
    if (!isShown(folder, path)) throw problem(`${what} names "${value}", which is outside this folder or hidden`);
    return path;
}

async function readMap(folder, map) {
    if (!isObject(map)) throw problem('map must be an object of { "https://address/": "./folder/" or "http://localhost:port/" }');
    const entries = [];
    for (const [address, target] of Object.entries(map)) {
        if (!isWeb(address) || !address.endsWith('/')) throw problem(`"${address}" in map must be a web address that ends with "/"`);
        const from = new URL(address);
        if (isWeb(target)) {
            const to = new URL(target);
            if (!LOCAL_HOSTS.includes(to.hostname) || !target.endsWith('/')) throw problem(`"${target}" in map must be an address on this computer that ends with "/"`);
            entries.push({ from: from.href, address: to.href });
        } else {
            const path = await pathInside(folder, target, `map["${address}"]`);
            if (!(await stat(path)).isDirectory()) throw problem(`map["${address}"] must name a folder`);
            entries.push({ from: from.href, prefix: from.pathname, folder: path });
        }
    }
    const prefixes = entries.filter((entry) => entry.folder).map((entry) => entry.prefix);
    if (new Set(prefixes).size !== prefixes.length) throw problem('two folders in map have the same path, so one address could mean both');
    // The longest address is the most exact one, so it is tried first.
    return entries.sort((a, b) => b.from.length - a.from.length);
}

/* Without a file, the folder of the app's first page is this folder. */
function defaultMap(manifest) {
    const page = addressesOf(manifest).find(({ field, url }) => /^(appUrl|entryPoints|widgets\[\d+\]\.url)/.test(field) && isWeb(url) && !LOCAL_HOSTS.includes(new URL(url).hostname));
    return page ? { [new URL('.', page.url).href]: './' } : {};
}

/** What `alianhub.dev.json` says about this computer. `submit` never reads it. */
export async function readDevSettings(folder, manifest) {
    const root = await realpath(folder);
    const file = await readJson(folder, DEV_FILE);
    if (file !== null && !isObject(file)) throw problem('it must hold a JSON object');
    const unknown = Object.keys(file || {}).filter((key) => !KNOWN_KEYS.includes(key));
    if (unknown.length) throw problem(`there is no setting called ${unknown.join(', ')}; use ${KNOWN_KEYS.join(', ')}`);
    const { map = defaultMap(manifest), server, config = {} } = file || {};
    if (!isObject(config)) throw problem('config must be an object');
    return {
        root,
        map: await readMap(root, map),
        server: server === undefined ? null : await pathInside(root, server, 'server'),
        config,
    };
}

/**
 * Where an address of the manifest is on this computer.
 * `files`: this command serves it. `local`: another server here does. `remote`: it is the live address.
 */
export function locate(address, map, filesOrigin) {
    const { href, hostname } = new URL(address);
    const entry = map.find(({ from }) => href.startsWith(from));
    if (!entry) return { kind: LOCAL_HOSTS.includes(hostname) ? 'local' : 'remote', url: href };
    const rest = href.slice(entry.from.length);
    if (entry.address) return { kind: 'local', url: entry.address + rest };
    return { kind: 'files', url: filesOrigin + entry.prefix + rest };
}
