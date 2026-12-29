import { hookSpecOf } from '../rules/manifest.cjs';
import { addressesOf } from '../src/storeRules.js';
import { METHOD_PERMISSIONS } from './dev/host/bridge.js';

const EXAMPLE_HOST = /(^|\.)example\.(com|net|org)$/;

/** The read permission an app needs before AlianHub sends it an event of this family. */
export const HOOK_PERMISSIONS = { task: 'tasks:read', comment: 'comments:read', project: 'projects:read', page: 'projects:read' };

const familyOf = (event) => String(event).split('.')[0];
const isExample = (url) => URL.canParse(url) && EXAMPLE_HOST.test(new URL(url).hostname);

export const exampleAddresses = (manifest) => addressesOf(manifest).filter(({ url }) => isExample(url)).map(({ field }) => field);

/** What passes the rules and would still not do what its author expects. */
export function adviceFor(manifest) {
    const advice = [];
    const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
    const { events, webhookUrl } = hookSpecOf(manifest);

    const examples = exampleAddresses(manifest);
    if (examples.length) advice.push(`${examples.join(', ')} still ${examples.length === 1 ? 'uses' : 'use'} an example address; put your own before you submit`);
    if (manifest.pluginType === 'app' && !manifest.appUrl) advice.push('an app without appUrl opens as "This app is not yet available."');
    if (events.length && !webhookUrl) advice.push('hooks names events but no webhookUrl, so nothing is sent');

    const missing = new Set(events.map((event) => HOOK_PERMISSIONS[familyOf(event)]).filter((permission) => permission && !permissions.includes(permission)));
    missing.forEach((permission) => advice.push(`some of the events in hooks are sent only to an app with the permission ${permission}`));
    if (events.some((event) => familyOf(event) === 'project')) advice.push('AlianHub accepts project events in hooks but does not send them yet');

    const used = new Set([...Object.values(METHOD_PERMISSIONS), ...Object.values(HOOK_PERMISSIONS)]);
    const unused = permissions.filter((permission) => !used.has(permission));
    if (unused.length) advice.push(`no call needs ${unused.join(', ')} yet; reviewers ask about permissions an app does not use`);
    return advice;
}
