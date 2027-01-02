const routes = require('./routes');
const { dbCollections } = require('../../Config/collections');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const runs = require('./runs');
const proposals = require('./proposals');
const engine = require('../Automations/engine');
const alerts = require('./alerts');
const schedules = require('./schedules/scheduler');

const REAP_PROPOSALS_JOB = 'agent.reap-stuck-proposals';
const REAP_PROPOSALS_EVERY_MS = 5 * 60 * 1000;
const SILENT_COMPUTERS_JOB = 'agent.silent-computer-runs';
const SILENT_COMPUTERS_EVERY_MS = 30 * 60 * 1000;

const forEachCompany = async (label, fn) => {
    const companies = await MongoDbCrudOpration(dbCollections.GLOBAL, { type: dbCollections.COMPANIES, data: [{}, '_id'] }, 'find');
    let total = 0;
    for (const c of companies || []) {
        // eslint-disable-next-line no-await-in-loop
        total += await fn(String(c._id)).catch((e) => { logger.error(`[agents] ${label} ${c._id}: ${e.message}`); return 0; });
    }
    return total;
};

/* A restart kills every in-flight run with the process; without this they stay
 * "running" in every counter until someone stops them by hand. */
const reapStaleRuns = async () => {
    const reaped = await forEachCompany('reap runs', async (companyId) => (await runs.reapStale(companyId)).reaped);
    if (reaped) logger.info(`[agents] marked ${reaped} run(s) from a previous process as failed`);
    return { reaped };
};

const reapStuckProposals = async () => {
    const reaped = await forEachCompany('reap proposals', async (companyId) => (await proposals.reapStuck(companyId)).reaped);
    if (reaped) logger.info(`[agents] failed ${reaped} proposal(s) stuck in applying`);
    return { reaped };
};

const markSilentComputerRuns = async () => {
    const marked = await forEachCompany('silent computer runs', async (companyId) => (await require('./computerRuns').markSilent(companyId)).marked);
    if (marked) logger.info(`[agents] ${marked} run(s) wait for a computer silent for a day`);
    return { marked };
};

exports.init = (app) => {
    routes.init(app);
    reapStaleRuns().catch((e) => logger.error(`[agents] reap failed: ${e.message}`));
    engine.defineRecurring(REAP_PROPOSALS_JOB, REAP_PROPOSALS_EVERY_MS, reapStuckProposals).catch((e) => logger.error(`[agents] ${REAP_PROPOSALS_JOB}: ${e.message}`));
    engine.defineRecurring(SILENT_COMPUTERS_JOB, SILENT_COMPUTERS_EVERY_MS, markSilentComputerRuns).catch((e) => logger.error(`[agents] ${SILENT_COMPUTERS_JOB}: ${e.message}`));
    engine.defineRecurring(alerts.JOB_NAME, alerts.intervalMs(), () => alerts.evaluateAll()).catch((e) => logger.error(`[agents] ${alerts.JOB_NAME}: ${e.message}`));
    engine.defineRecurring(schedules.JOB_NAME, schedules.intervalMs(), require('../Entitlements/lifecycleGuard').whenWritable(schedules.JOB_NAME, () => schedules.tickAll())).catch((e) => logger.error(`[agents] ${schedules.JOB_NAME}: ${e.message}`));
};

exports.reapStaleRuns = reapStaleRuns;
exports.reapStuckProposals = reapStuckProposals;
exports.markSilentComputerRuns = markSilentComputerRuns;
exports.SILENT_COMPUTERS_JOB = SILENT_COMPUTERS_JOB;
exports.REAP_PROPOSALS_JOB = REAP_PROPOSALS_JOB;
exports.REAP_PROPOSALS_EVERY_MS = REAP_PROPOSALS_EVERY_MS;
