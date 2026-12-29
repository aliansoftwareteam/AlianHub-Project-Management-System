const logger = require('../../../Config/loggerConfig');
const client = require('./client');
const blocks = require('./blocks');
const { syncCatalog } = require('./sync');
const { sendUsage } = require('./usage');
const { retryUnsent } = require('./reviews');

const FIRST_SYNC_MS = 30 * 1000;

/* A store that refuses one job still gets the others; one that does not answer is not asked again this time. */
async function run() {
    if (!client.isEnabled()) return;
    const jobs = [['catalog', syncCatalog], ['reviews', retryUnsent], ['usage', sendUsage]];
    for (const [name, job] of jobs) {
        try {
            // eslint-disable-next-line no-await-in-loop
            await job();
        } catch (error) {
            logger.warn(`[marketplace] ${name}: ${error.message}`);
            if (!error.fromStore) return;
        }
    }
}

/* Spread out, so a fleet of servers restarted together does not reach the store in the same second. */
function start() {
    blocks.start();
    const timer = setTimeout(run, FIRST_SYNC_MS + Math.floor(Math.random() * FIRST_SYNC_MS));
    if (timer.unref) timer.unref();
}

const cronRule = () => `${Math.floor(Math.random() * 60)} ${Math.floor(Math.random() * 6)}-23/6 * * *`;

module.exports = { run, start, cronRule };
