const schedule = require("node-schedule");
const logger = require("./Config/loggerConfig");
const { recordCronRun } = require("./Config/instanceState");
const { oncePerInstall } = require("./Config/cache/oncePerInstall");
const taskIndexRef = require("./Modules/taskIndex/controller");
const { handleBucketSizeUpdateCron } = require(`./common-storage/common-${process.env.STORAGE_TYPE}.js`);
const aiRef = require("./Modules/AI/controller");
const screenshotRetention = require("./Modules/ScreenshotRetention/helper");
const autoArchive = require("./Modules/projectSetting/autoArchive");
const projectClose = require("./Modules/projectClose/helper");
const recurringTasks = require("./Modules/RecurringTasks/controller");
const reminders = require("./Modules/Reminders/controller");
const timeReminders = require("./Modules/TimeSheet/controller/timeReminders");
const auditRecorder = require("./Modules/Audit/recorder");
const scheduledReports = require("./Modules/ScheduledReports/controller");
const ssoDomainRecheck = require("./Modules/SSO/domainRecheck");
const credentialExpiryNotices = require("./Modules/ApiTokens/expiryNotices");
const projectDailyLook = require("./Modules/Agents/manager/dailyLook");
const projectTriage = require("./Modules/Agents/managerTriage");
const appConnections = require("./Modules/Integrations/appConnections/scheduler");
const storageReconcile = require("./common-storage/storageReconcile");
const platformEntitlements = require("./Modules/Platform/entitlements");
const platformSupport = require("./Modules/Platform/supportSession");
const { whenWritable } = require("./Modules/Entitlements/lifecycleGuard");
const updateChecker = require("./Modules/Instance/updateChecker");

// UTC unless the operator pins another zone: the only choice that survives a DST
// switch, a container reboot or a base-image swap without shifting schedules.
const CRON_TZ = process.env.CRON_TZ || 'UTC';
const HOUR = 60 * 60;

/* `onEvery` is for work on this process's own memory; the rest runs on one server of the install (`everySeconds` where
 * the minute is drawn per process). */
const job = (name, rule, run, { onEvery = false, everySeconds = 0 } = {}) => schedule.scheduleJob({ rule, tz: CRON_TZ }, async (fireDate) => {
    logger.info(`[Cron] ${name}`);
    try {
        const { ran } = onEvery ? { ran: true, result: await run() } : await oncePerInstall(name, fireDate, run, { everySeconds });
        if (ran) recordCronRun(name);
    } catch (err) {
        recordCronRun(name, { ok: false, error: err });
        logger.error(`[Cron] ${name} failed: ${err && err.message ? err.message : err}`);
    }
});

// Jobs that change work on people's behalf wait while a hosted instance is read-only or suspended (064).
const writer = (name, rule, run) => job(name, rule, whenWritable(name, run));

// Off-peak spread: the heavy cleanups sit at 00:30, 01:00, 02:00 and 03:00 so they
// never stack on the midnight jobs.
job('bucketSize', '0 0 * * *', () => handleBucketSizeUpdateCron());
job('aiRequestCountReset', '0 0 * * *', () => aiRef.resetAiRequestCount());
writer('screenshotRetention', '30 0 * * *', () => screenshotRetention.runRetentionForAllCompanies());
writer('autoArchive', '0 1 * * *', () => autoArchive.runAutoArchiveForAllCompanies());
job('auditRetention', '0 2 * * *', () => auditRecorder.runAuditRetentionForAllCompanies());
job('auditChainMirror', '* * * * *', () => require('./Modules/Audit/chain').flushMirrors(), { onEvery: true });
writer('projectAutoClose', '0 3 * * *', () => projectClose.runAutoCloseForAllCompanies());
job('ssoDomainRecheck', '30 3 * * *', () => ssoDomainRecheck.runSsoDomainRecheckForAllCompanies());
// A random minute after 03:30, so the instances sharing a bucket do not all list it at once.
job('storageUsage', `${30 + Math.floor(Math.random() * 30)} 3 * * *`, () => storageReconcile.reconcileAll(), { everySeconds: 12 * HOUR });
job('taskIndex', '0 * * * *', () => taskIndexRef.createUnIndexTask());
writer('scheduledReports', '0 * * * *', () => scheduledReports.runScheduledReportsForAllCompanies());
job('credentialExpiryNotices', '15 * * * *', () => credentialExpiryNotices.runForAllCompanies());
// Hourly, yet a project is looked at once a day: each look takes the project's mark for the day first.
writer('projectDailyLook', '45 * * * *', () => projectDailyLook.runForAllCompanies());
writer('projectTriage', '50 * * * *', () => projectTriage.runForAllCompanies());
writer('recurringTasks', '*/15 * * * *', () => recurringTasks.runRecurringForAllCompanies());
writer('reminders', '* * * * *', () => reminders.runRemindersForAllCompanies());
writer('appConnections', '*/5 * * * *', () => appConnections.runForAllCompanies());
writer('timeReminders', '0 17 * * *', () => timeReminders.runRemindersForAllCompanies());
// Hosted only: a missed entitlements push is recovered within 6 hours, and a support session ends on
// time even when the process restarted after it began.
if (require("./Config/hostingMode").isManaged()) {
    job('platformEntitlementsPull', `${Math.floor(Math.random() * 60)} */6 * * *`, () => platformEntitlements.pullEntitlements(), { everySeconds: 3 * HOUR });
    job('platformSupportExpiry', '* * * * *', () => platformSupport.expireDueSupportSession());
    job('mailQueue', '*/10 * * * *', () => require("./Modules/Entitlements/mailCap").flushQueue());
}

job('updateCheck', `${Math.floor(Math.random() * 60)} 4 * * *`, () => updateChecker.checkForUpdate(), { everySeconds: 12 * HOUR });

module.exports = { job, writer, CRON_TZ };
