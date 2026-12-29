import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CliError } from './errors.js';

export const MANIFEST_FILE = 'manifest.json';

/** The parsed file, or null when there is none. */
export async function readJson(folder, name) {
    let text;
    try {
        text = await readFile(join(folder, name), 'utf8');
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw new CliError(`${name} could not be read: ${error.code || error.message}`);
    }
    try {
        return JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch (error) {
        throw new CliError(`${name} is not valid JSON: ${error.message}`);
    }
}

export async function readManifest(folder) {
    const manifest = await readJson(folder, MANIFEST_FILE);
    if (manifest === null) throw new CliError(`There is no ${MANIFEST_FILE} in ${folder}.`);
    return manifest;
}
