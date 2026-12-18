import { runRegex, codedError } from './shared';

export const REGEX_TIMEOUT_MS = 1500;

/* A worker can be killed when a pattern backtracks forever; running it on the page would freeze the tab. */
export function runRegexIsolated(options, { timeout = REGEX_TIMEOUT_MS, createWorker } = {}) {
    const make = createWorker || (typeof Worker === 'undefined' ? null : () => new Worker(new URL('./regexWorker.js', import.meta.url)));
    if (!make) return Promise.resolve().then(() => runRegex(options));
    return new Promise((resolve, reject) => {
        const worker = make();
        const finish = (fn, value) => {
            clearTimeout(timer);
            worker.terminate();
            fn(value);
        };
        const timer = setTimeout(() => finish(reject, codedError('regex_timeout', { ms: timeout })), timeout);
        worker.onmessage = (event) => (event.data.error ? finish(reject, new Error(event.data.error)) : finish(resolve, event.data.result));
        worker.onerror = (event) => {
            event.preventDefault?.();
            finish(reject, new Error(event.message || 'worker error'));
        };
        worker.postMessage(JSON.parse(JSON.stringify(options)));
    });
}
