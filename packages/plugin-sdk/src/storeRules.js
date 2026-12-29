import { BlockList, isIP } from 'node:net';
import vm from 'node:vm';
import semver from 'semver';
import { hookSpecOf, validateManifest } from '../rules/manifest.cjs';
import { MAX_TEXT as MAX_SETTING } from '../rules/settingsFields.cjs';

const MAX_BYTES = 64 * 1024;
const MAX_DEPTH = 10;
const MAX_URL = 2048;
const MAX_TEXT = 200;
const PATTERN_DEADLINE_MS = 100;
const OFFICIAL_PREFIX = 'alianhub-';
const SET_BY_THE_STORE = ['featured', 'bundled', 'registryMeta'];
const NOT_A_KEY = ['', '__proto__', 'constructor', 'prototype'];
const PUBLIC_ADDRESS = 'must be an https address on the public internet';

const PRIVATE_NAMES = [
    'localhost', 'local', 'localdomain', 'internal', 'intranet', 'private', 'corp', 'lan', 'home', 'arpa', 'onion', 'test', 'example', 'invalid',
];
const PRIVATE_IPV4 = [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['168.63.129.16', 32], ['169.254.0.0', 16], ['172.16.0.0', 12],
    ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
    ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const PUBLIC_IPV6 = [['2000::', 3]];
const PRIVATE_IPV6 = [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]];

function networks(family, rows) {
    const list = new BlockList();
    rows.forEach(([address, bits]) => list.addSubnet(address, bits, family));
    return list;
}

const privateIpv4 = networks('ipv4', PRIVATE_IPV4);
const publicIpv6 = networks('ipv6', PUBLIC_IPV6);
const privateIpv6 = networks('ipv6', PRIVATE_IPV6);

function isPublicHost(hostname) {
    const host = hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
    if (isIP(host) === 4) return !privateIpv4.check(host, 'ipv4');
    if (isIP(host) === 6) return publicIpv6.check(host, 'ipv6') && !privateIpv6.check(host, 'ipv6');
    const labels = host.split('.');
    return labels.length > 1 && labels.every(Boolean) && !PRIVATE_NAMES.includes(labels.at(-1));
}

function isPublicHttps(value) {
    if (typeof value !== 'string' || value.length > MAX_URL || !URL.canParse(value)) return false;
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && isPublicHost(url.hostname);
}

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const listOf = (value) => (Array.isArray(value) ? value : []);
const isSet = (value) => value !== undefined && value !== null && value !== '';

function namedAddresses(manifest) {
    const found = [
        ['appUrl', manifest?.appUrl],
        ['entryPoints.taskPanel.url', manifest?.entryPoints?.taskPanel?.url],
        ...listOf(manifest?.widgets).flatMap((widget, i) => [
            [`widgets[${i}].url`, widget?.url],
            [`widgets[${i}].dataUrl`, widget?.dataUrl],
        ]),
        ['hooks.webhookUrl', hookSpecOf(manifest).webhookUrl],
        ...listOf(manifest?.screenshots).map((shot, i) => [`screenshots[${i}].url`, shot?.url]),
        ['authorUrl', manifest?.authorUrl],
    ];
    return found.filter(([, url]) => isSet(url)).map(([field, url]) => ({ field, url }));
}

/** Every address a manifest names, with the field it is in. */
export const addressesOf = (manifest) => namedAddresses(manifest).filter(({ url }) => typeof url === 'string');

/* What the store cannot keep at all, whatever the fields say. */
function shapeProblem(value, depth = 1) {
    if (value === null || typeof value !== 'object') return '';
    if (depth > MAX_DEPTH) return `the manifest is nested more than ${MAX_DEPTH} levels deep`;
    for (const [key, item] of Object.entries(value)) {
        if (!Array.isArray(value) && (NOT_A_KEY.includes(key) || key.startsWith('$') || key.includes('.'))) return `"${key}" cannot be used as a key`;
        const problem = shapeProblem(item, depth + 1);
        if (problem) return problem;
    }
    return '';
}

function refusalOf(manifest) {
    if (!isObject(manifest)) return 'Manifest must be a JSON object';
    const problem = shapeProblem(manifest);
    if (problem) return problem;
    return Buffer.byteLength(JSON.stringify(manifest)) > MAX_BYTES ? `the manifest is larger than ${MAX_BYTES / 1024} KB` : '';
}

const hasTestedDefault = (field) => isObject(field) && typeof field.pattern === 'string'
    && typeof field.default === 'string' && field.default !== '' && field.default.length <= MAX_SETTING;

/* A pattern can be written to run for hours on its own default, so the shared rules do not get that default: the pattern runs here, with a deadline. */
function withoutTestedDefaults(manifest) {
    const fields = listOf(manifest?.settingsPanel?.fields);
    if (!fields.some(hasTestedDefault)) return manifest;
    return {
        ...manifest,
        settingsPanel: { ...manifest.settingsPanel, fields: fields.map((field) => (hasTestedDefault(field) ? { ...field, default: undefined } : field)) },
    };
}

function patternProblems(manifest) {
    return listOf(manifest.settingsPanel?.fields).flatMap((field, i) => {
        if (!hasTestedDefault(field)) return [];
        const { pattern, default: value } = field;
        try {
            const fits = vm.runInNewContext("new RegExp('^(?:' + pattern + ')$').test(value)", { pattern, value }, { timeout: PATTERN_DEADLINE_MS });
            return fits ? [] : [`settingsPanel.fields[${i}].default does not fit the field`];
        } catch {
            return [`settingsPanel.fields[${i}].pattern takes too long to check`];
        }
    });
}

/** What every AlianHub server would refuse the manifest for. */
export function serverProblems(manifest) {
    const { valid, errors } = validateManifest(withoutTestedDefaults(manifest));
    return valid ? patternProblems(manifest) : errors;
}

function lengthProblem(field, value, min, max) {
    const fits = typeof value === 'string' && value.trim().length >= min && value.length <= max;
    return fits ? [] : [`${field} must be ${min} to ${max} characters`];
}

function storeProblems(manifest) {
    const { id, name, version, description } = manifest;
    const problems = [];
    if (id && typeof id === 'string') {
        problems.push(...lengthProblem('id', id, 3, 60));
        if (id.startsWith(OFFICIAL_PREFIX)) problems.push(`id may not start with ${OFFICIAL_PREFIX}`);
    }
    if (name && typeof name === 'string') {
        problems.push(...lengthProblem('name', name, 1, 60));
        if (/\p{Cc}/u.test(name)) problems.push('name must be one line of text');
    }
    problems.push(...lengthProblem('description', description, 20, 2000));
    if (semver.valid(version) && semver.valid(version) !== version) problems.push('version must be written as 1.2.3, or 1.2.3-beta.1 for an early version');
    ['author', 'icon'].forEach((field) => {
        const value = manifest[field];
        if (value !== undefined && (typeof value !== 'string' || value.length > MAX_TEXT)) problems.push(`${field} must be text of at most ${MAX_TEXT} characters`);
    });
    namedAddresses(manifest).filter(({ url }) => !isPublicHttps(url)).forEach(({ field }) => problems.push(`${field} ${PUBLIC_ADDRESS}`));
    return problems;
}

/** The shared manifest rules plus the ones the store adds. The store checks all of this again. */
export function validateForStore(manifest) {
    const refusal = refusalOf(manifest);
    if (refusal) return { valid: false, errors: [refusal], warnings: [] };

    const shared = serverProblems(manifest).map((error) => error.replace(/must be an https URL \(http only on localhost\).*$/, PUBLIC_ADDRESS));
    const errors = [...new Set([...shared, ...storeProblems(manifest)])];
    const warnings = SET_BY_THE_STORE.filter((field) => manifest[field] !== undefined).map((field) => `${field} is set by the store, so yours is dropped`);
    return { valid: errors.length === 0, errors, warnings };
}
