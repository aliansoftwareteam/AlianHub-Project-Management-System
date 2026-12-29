import { CliError } from './errors.js';

export const KEY_VARIABLE = 'ALIANHUB_DEVELOPER_KEY';
export const URL_VARIABLE = 'ALIANHUB_STORE_URL';
const DEFAULT_URL = 'https://account.alianhub.com/api/marketplace/v1';
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const TIMEOUT_MS = 30000;

/** Text from the store goes to a terminal, so control characters are dropped and the key is never echoed. */
export function plainText(value, key) {
    // eslint-disable-next-line no-control-regex
    const text = String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
    return key ? text.split(key).join('ahd_…') : text;
}

function baseUrlFrom(value) {
    if (!URL.canParse(value)) throw new CliError(`${URL_VARIABLE} is not an address.`);
    const url = new URL(value);
    const isAllowed = url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname));
    if (!isAllowed) throw new CliError(`${URL_VARIABLE} must be an https address. Your key is never sent over http, except to this computer.`);
    if (url.username || url.password || url.search || url.hash) throw new CliError(`${URL_VARIABLE} must be a plain address, without a name, a password or a query.`);
    return url.href.replace(/\/+$/, '');
}

function keyFrom(env, base) {
    const key = String(env[KEY_VARIABLE] || '').trim();
    if (!key) throw new CliError(`Set ${KEY_VARIABLE} to a developer key first. You make one at ${new URL(base).origin}/developer.`);
    if (!/^ahd_[\x21-\x7e]+$/.test(key)) throw new CliError(`${KEY_VARIABLE} does not hold a developer key. A key starts with "ahd_".`);
    return key;
}

export function openStore(env) {
    const base = baseUrlFrom(String(env[URL_VARIABLE] || '').trim() || DEFAULT_URL);
    const key = keyFrom(env, base);
    const clean = (value) => plainText(value, key);

    async function request(method, path, body) {
        let response;
        let text;
        try {
            response = await fetch(base + path, {
                method,
                // A redirect would carry the key to an address nobody chose.
                redirect: 'manual',
                signal: AbortSignal.timeout(TIMEOUT_MS),
                headers: {
                    Accept: 'application/json',
                    Authorization: `Bearer ${key}`,
                    ...(body ? { 'Content-Type': 'application/json' } : {}),
                },
                body: body ? JSON.stringify(body) : undefined,
            });
            text = await response.text();
        } catch (error) {
            const reason = error.name === 'TimeoutError' ? 'it did not answer in time' : (error.cause?.code || error.cause?.message || error.message);
            throw new CliError(`The store at ${base} could not be reached: ${clean(reason)}.`);
        }
        if (response.status >= 300 && response.status < 400) throw new CliError(`The store answered with a redirect, which is not followed. Check ${URL_VARIABLE}.`);

        let answer = null;
        try { answer = JSON.parse(text); } catch { /* reported below */ }
        if (response.ok && answer?.status === true && answer.data) return answer.data;
        if (response.status === 401) throw new CliError(`The store does not accept this key. It may have been revoked; make a new one at ${new URL(base).origin}/developer.`);
        const reason = clean(answer?.statusText || answer?.message) || `The store answered ${response.status}.`;
        throw Object.assign(new CliError(reason), { statusCode: response.status, data: answer?.data });
    }

    return {
        base,
        clean,
        me: () => request('GET', '/me'),
        submit: (submission) => request('POST', '/submissions', submission),
        submission: (id) => request('GET', `/submissions/${encodeURIComponent(id)}`),
    };
}
