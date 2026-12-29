import { readFile } from 'node:fs/promises';
import { validateForStore } from '../src/storeRules.js';
import { exampleAddresses } from './advice.js';
import { CliError } from './errors.js';
import { MANIFEST_FILE, readManifest } from './manifestFile.js';
import { openStore } from './store.js';
import { listed, problemsText } from './validate.js';

const MAX_RELEASE_NOTES = 5000;
const MAX_REVIEW_NOTES = 2000;

const MEANING = {
    draft: 'It is saved and not sent yet.',
    submitted: 'The automated checks are running.',
    in_review: 'The checks are done, and it waits for a reviewer.',
    published: 'It is in the Marketplace. A server offers it after it next reads the list, at most 6 hours later.',
    rejected: 'It was not accepted. Change it and submit again.',
    withdrawn: 'It was taken back.',
};

const wordsOf = (status) => String(status).replace(/_/g, ' ');

const checkLines = (checks) => checks.map(({ name, result, messages }) => [`${name}: ${result}`, ...(messages || [])].join('\n      '));

function describe({ pluginId, version, status, checks, decision }) {
    const lines = [`${pluginId} ${version}: ${wordsOf(status)}. ${MEANING[status] || ''}`.trim()];
    if (decision?.reason) lines.push(`Reason: ${decision.reason}`);
    if (checks?.length) lines.push(`Checks:\n${listed(checkLines(checks))}`);
    return lines.join('\n');
}

function releaseNotesOf(manifest) {
    const entries = Array.isArray(manifest.changelog) ? manifest.changelog : [];
    return entries.find((entry) => entry?.version === manifest.version)?.changes || '';
}

async function readNotes(file) {
    try {
        return (await readFile(file, 'utf8')).replace(/^\uFEFF/, '').trim();
    } catch (error) {
        throw new CliError(`${file} could not be read: ${error.code || error.message}`);
    }
}

function refusalText({ message, data }) {
    const details = [...(data.errors || [])];
    if (data.submission) details.push(`version ${data.submission.version}, ${wordsOf(data.submission.status)}: alianhub-plugin status ${data.submission.id}`);
    return [`The store did not take ${MANIFEST_FILE}: ${message}`, ...(details.length ? [listed(details)] : [])].join('\n');
}

export async function submit({ folder, values, env, out, err }) {
    const manifest = await readManifest(folder);
    const notes = values['notes-file'] ? await readNotes(values['notes-file']) : values.notes;
    const releaseNotes = notes ?? releaseNotesOf(manifest);
    const reviewNotes = values['review-notes'] ?? '';

    const { errors } = validateForStore(manifest);
    exampleAddresses(manifest).forEach((field) => errors.push(`${field} still uses an example address`));
    if (errors.length) {
        err(`Nothing was sent. ${problemsText(errors)}`);
        return 1;
    }
    if (releaseNotes.length > MAX_RELEASE_NOTES) throw new CliError(`Nothing was sent. Release notes may have at most ${MAX_RELEASE_NOTES} characters.`);
    if (reviewNotes.length > MAX_REVIEW_NOTES) throw new CliError(`Nothing was sent. The note for the reviewer may have at most ${MAX_REVIEW_NOTES} characters.`);

    const store = openStore(env);
    let submission;
    try {
        submission = await store.submit({ manifest, releaseNotes, reviewNotes });
    } catch (error) {
        if (!error.data) throw error;
        err(store.clean(refusalText(error)));
        return 1;
    }
    out(store.clean(describe(submission)));
    out(store.clean(`\nTo see where it stands: alianhub-plugin status ${submission.id}`));
    return 0;
}

const appLine = ({ pluginId, status, liveVersion }) => `${pluginId}: ${wordsOf(status)}, ${liveVersion ? `${liveVersion} is live` : 'nothing is live'}`;

export async function status({ id, env, out }) {
    const store = openStore(env);
    if (id) {
        out(store.clean(describe(await store.submission(id))));
        return 0;
    }
    const { developer, apps } = await store.me();
    out(store.clean(`Apps of ${developer.name}:`));
    out(apps.length ? store.clean(listed(apps.map(appLine))) : '  None yet. Send the first one with: alianhub-plugin submit');
    return 0;
}
