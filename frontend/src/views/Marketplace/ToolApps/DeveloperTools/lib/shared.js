/* One copy of the logic the agent tools run too. The Docker frontend stage must COPY this backend folder. */
import dev from '../../../../../../../Modules/Plugins/helpers/toolApps/developer/index.js';

export const {
    formatJson, parseJson, diffJson,
    bytesToBase64, base64ToBytes, encodeText, decodeText,
    decodeJwt,
    parseTimestamp, describeTimestamp, assertTimeZone,
    parseCron, nextRuns, explainCron, MAX_RUNS,
    generateIds, randomFromAlphabet, entropyBits, MAX_COUNT,
    ALGORITHMS, hashBytes, hashAll,
    runRegex, LIMITS,
} = dev;

export function codedError(code, params = {}, message = code) {
    return Object.assign(new Error(message), { code, params });
}

/* Coded errors from this app's own modules have translations; anything else shows its own message. */
export function errorText(t, error) {
    if (error && error.code && typeof error.code === 'string') {
        const key = `DevTools.err_${error.code}`;
        const text = t(key, error.params || {});
        if (text !== key) return text;
    }
    return t('ToolApps.error_prefix', { message: error && error.message ? error.message : String(error) });
}
