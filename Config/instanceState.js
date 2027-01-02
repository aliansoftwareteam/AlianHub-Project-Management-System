const { acrossServers } = require('./cache/acrossServers');

/* Operational state of this process. Nothing here survives a restart on purpose:
 * maintenance is something an operator switches on for the minutes a restore
 * takes, and a migration failure is re-evaluated at every boot. */
const state = {
    bootedAt: new Date(),
    maintenance: false,
    migrationError: null,
    migrationsPending: 0,
    migrationsApplied: 0,
    cron: {},
};

/* One server of the install runs a job, and the Instance page of any of them shows when. */
const noteCronRun = acrossServers('cron:ran', (name, run) => { state.cron[name] = run; });

function recordCronRun(name, { ok = true, error = null } = {}) {
    noteCronRun(name, { lastRunAt: new Date(), ok, error: error ? String(error.message || error) : null });
}

const setMaintenanceMode = acrossServers('maintenance', (on) => { state.maintenance = Boolean(on); });

module.exports = { state, recordCronRun, setMaintenanceMode };
