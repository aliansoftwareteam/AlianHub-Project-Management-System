import { validateForStore } from '../src/storeRules.js';
import { adviceFor } from './advice.js';
import { MANIFEST_FILE, readManifest } from './manifestFile.js';

export const listed = (lines) => lines.map((line) => `  - ${line}`).join('\n');

export const problemsText = (errors) => `${MANIFEST_FILE} has ${errors.length === 1 ? '1 problem' : `${errors.length} problems`}:\n${listed(errors)}`;

export async function validate({ folder, out, err }) {
    const manifest = await readManifest(folder);
    const { errors, warnings } = validateForStore(manifest);
    if (errors.length) {
        err(problemsText(errors));
        return 1;
    }
    out(`${manifest.id} ${manifest.version} follows the rules of the marketplace.`);
    const notes = [...warnings, ...adviceFor(manifest)];
    if (notes.length) out(`\nWorth a look:\n${listed(notes)}`);
    return 0;
}
