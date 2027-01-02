const cache = require('../../Config/cache');

const NOT_CLEARED = 'Redis could not be reached, so the saved copies were not cleared. Press "Clear saved copies" on Settings > Instance.';

/* Without Redis the copies are in the server's own memory, which a script cannot reach: there a restart clears them. */
async function clearSavedCopies({ warn = (line) => console.error(line) } = {}) {
    if (!cache.isConfigured()) return false;
    try {
        await cache.connect();
        const { connected } = await cache.status();
        if (connected) await cache.clearCached();
        else warn(NOT_CLEARED);
        return connected;
    } catch {
        warn(NOT_CLEARED);
        return false;
    } finally {
        await cache.disconnect();
    }
}

/* Clears after a change that failed halfway too, since what it had written is in the database. */
async function changingData(change, options) {
    try {
        return await change();
    } finally {
        await clearSavedCopies(options);
    }
}

module.exports = { clearSavedCopies, changingData, NOT_CLEARED };
