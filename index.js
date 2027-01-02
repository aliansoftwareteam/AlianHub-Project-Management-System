require('./Config/telemetry').boot();
require('./Config/processGuards').install();
require('./Config/buildInfo').start();
const express = require("express");
const fs = require("fs");
const path = require('path');

const bodyParser = require("body-parser");
const config =  require('./Config/config.js');
const { loadDotEnv, applyEnvMap } = require('./Config/applyEnv.js');
loadDotEnv();
require('./Config/hostingMode').refuseBadBoot();
const { makeDefaultBrandSettings } = require("./Modules/Admin/common/controller.js");
const { installCors } = require('./utils/cors.js');
const { trustProxySetting } = require('./Config/trustProxy.js');
const { getHealth, versionBody } = require('./Modules/Instance/health.js');

const app = express();
// Honour X-Forwarded-For from the reverse proxy in front of the process, so rate
// limiting keys on the client and not on the proxy. TRUST_PROXY takes a hop count
// or "true" for hosted setups.
app.set('trust proxy', trustProxySetting(process.env.TRUST_PROXY));

// CORS allow-list is env-driven; see utils/cors.js.
installCors(app);

require('./Config/securityHeaders').install(app);

require('./Config/globalRateLimit').install(app);
// 2MB covers every JSON body the app sends; uploads go through multer with their
// own limits. BODY_LIMIT raises it for bulk imports.
const BODY_LIMIT = process.env.BODY_LIMIT || '2mb';
app.use(bodyParser.urlencoded({ extended: true, limit: BODY_LIMIT }));
app.use(bodyParser.json({ limit: BODY_LIMIT }));
app.use(bodyParser.raw({ limit: BODY_LIMIT }));
app.use(require('./Config/requestLog').requestLog());

require('./Config/appShellWorker').install(app, path.join(__dirname, './frontend/dist'));
app.use(require('./Config/shellPage').shellPage(path.join(__dirname, './frontend/dist/index.html')));
app.use(express.static(path.join(__dirname, './frontend/dist')));
app.use(require('./Modules/Instance/maintenance.js').maintenanceGuard);
require('./Config/setMiddleware.js').setPlanGuards(app);
app.use(require('./Config/billingRoutes').closeBillingWhenHosted);

// ADD DEFAULT BRAND SETTINGS
makeDefaultBrandSettings()
.catch((error) => {
    console.log("makeDefaultBrandSettings: ", error);
});

app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
// Real 4xx for API/MCP tokens and anyone sending Prefer: status-codes; the app keeps its 200 + {status:false}.
app.use(require('./Config/strictStatus').strictStatus());

function initializeControllers() {
    const { startInterval } = require("./middlewares/mongoConnector/helper.js");
    startInterval();
    const { currentDirectory } = require(`./common-storage/common-${process.env.STORAGE_TYPE}.js`);
    //IMPORT CUSTOM FILES
    // First, so its perimeter (Modules/Agents/guard.js) stands in front of every module's routes.
    require('./Modules/Agents/init').init(app);
    require('./Modules/Auth/init').init(app);
    require('./Modules/SSO/init').init(app);
    require('./Modules/Audit/init').init(app);
    require('./Modules/Mcp/init').init(app);
    require('./Modules/OAuthServer/init').init(app);
    require('./Modules/AgentSessions/init').init(app);
    require('./Modules/Scim/init').init(app);
    require('./Modules/Pto/init').init(app);
    require('./Modules/Portfolio/init').init(app);
    require('./Modules/ProjectDashboard/init').init(app);
    require('./Modules/CustomReports/init').init(app);
    require('./Modules/VarianceReport/init').init(app);
    require('./Modules/CapacityPlanning/init').init(app);
    require('./Modules/ScheduledReports/init').init(app);
    require('./Modules/EmailIn/init').init(app);
    require('./Modules/Calendar/init').init(app);
    require('./Modules/Automations/init').init(app);
    require('./Modules/Knowledge/init').init(app);
    require('./Modules/Workflows/init').init(app);
    require('./Modules/Integrations/init').init(app);
    require('./Modules/Inbox/init').init(app);
    require('./Modules/ImportSettings/init').init(app);
    require('./Modules/Tasks/init.js').init(app);
    require('./Modules/Sprints/init.js').init(app);
    require('./Modules/Calls/init.js').init(app);
    require('./Modules/AgileReports/init').init(app);
    require('./Modules/Export/init').init(app);
    require('./Modules/RecurringTasks/init').init(app);
    require('./Modules/AssignmentRules/init').init(app);
    require('./Modules/Reminders/init').init(app);
    require('./Modules/GeneralReminders/init').init(app);
    require('./Modules/Notes/init').init(app);
    require('./Modules/Clips/init').init(app);
    require('./Modules/LogTime/init.js').init(app);
    require('./Modules/TimesheetApproval/init').init(app);
    require('./Modules/Milestone/init.js').init(app);
    require('./Modules/Company/init.js').init(app);
    require('./Modules/trackerDownload/init.js').init(app);
    require('./Modules/DesktopTracker/init').init(app);
    require('./Modules/notification/notification-middleware/init').init(app);
    require('./Modules/notification/prepare-notification-data/init').init(app);
    require('./Modules/projectSetting/init').init(app);
    require('./Modules/taskIndex/init').init(app);
    require('./Modules/createProject/init.js').init(app);
    require('./Modules/notification-count/init').init(app);
    require('./Modules/trackerUserPermission/init').init(app);
    require('./Modules/Instance/init').init(app);
    require('./Modules/Platform/init').init(app);
    require('./Modules/Entitlements/init').init(app);
    require('./Modules/CspReport/init').init(app);
    require('./Modules/Pickers/init').init(app);
    require('./Modules/ScreenshotRetention/init').init(app);
    require('./Modules/projectClose/init').init(app);
    if (process.env.CRON_ENABLED !== 'false') {
        require('./cron.js');
    }
    require('./Modules/Admin/admin.js').init(app);
    require('./Modules/emailTemplate/init').init(app);
    require('./Modules/EmailNotification/init').init(app);
    require(`./Modules/storage/${currentDirectory}/init`).init(app);
    require('./Modules/AI/init').init(app);
    require('./Modules/AIProjectGenerator/init').init(app);
    require('./Modules/Users/init').init(app);
    require('./Modules/Project/init').init(app);
    require('./Modules/PersonalList/init').init(app);
    require('./Modules/Teams/init').init(app);
    require('./Modules/tours/init').init(app);
    require('./Modules/AdvancedGlobalFilter/init.js').init(app);
    require('./Modules/settings/settingCurrency/init').init(app);
    require('./Modules/settings/settingNotifications/init').init(app);
    require('./Modules/projectRules/init').init(app);
    require('./Modules/Webhooks/init').init(app);
    require('./Modules/Secrets/init').init(app);
    require('./Modules/ProviderKeys/init').init(app);
    require('./Modules/Connectors/init').init(app);
    require('./Modules/AiSwitch/init').init(app);
    require('./Modules/Reactions/init').init(app);
    require('./Modules/RecentVisits/init').init(app);
    require('./Modules/GlobalSearch/init').init(app);
    require('./Modules/Epics/init').init(app);
    require('./Modules/ExportJobs/init').init(app);
    require('./Modules/ApiTokens/init').init(app);
    require('./Modules/Pages/init').init(app);
    require('./Modules/Trash/init').init(app);
    require('./Modules/ProjectDuplicate/init').init(app);
    require('./Modules/ProjectSnapshots/init').init(app);
    require('./Modules/Forms/init').init(app);
    require('./Modules/PublicShares/init').init(app);
    require('./Modules/WhoCanSee/init').init(app);
    require('./Modules/Importers/init').init(app);
    require('./Modules/EstimatedTime/init').init(app);
    require('./Modules/CustomField/init').init(app);
    require('./Modules/ProjectTemplates/init').init(app);
    require('./Modules/TaskTemplates/init').init(app);
    require('./Modules/ViewTemplates/init').init(app);
    require('./Modules/Goals/init').init(app);
    require('./Modules/Whiteboards/init').init(app);
    require('./Modules/settings/templates/init').init(app);
    require('./Modules/settings/ProjectStatusTemplate/init').init(app);
    require('./Modules/settings/securityPermissions/init').init(app);
    require('./Modules/settings/restrictedExtensions/init').init(app);
    require('./Modules/UserId/init').init(app);
    require('./Modules/settings/Members/init').init(app);
    require('./Modules/Apps/init').init(app)
    require('./Modules/Plugins/init').init(app)
    require('./Modules/projectTabs/init').init(app)
    require('./Modules/Comments/init').init(app);
    require('./Modules/TimeSheet/init').init(app);
    require('./Modules/MainChats/init').init(app);
    require('./Modules/notification/app-notification/init').init(app);
    require('./Modules/History/init').init(app);
    require('./Modules/settings/Category/init').init(app);
    require('./Modules/settings/Roles/init').init(app);
    require('./Modules/settings/Designation/init').init(app);
    require('./Modules/settings/ProjectSkills/init').init(app);
    require('./Modules/settings/CompanyUserStatus/init').init(app);
    require('./Modules/settings/fileExtensions/init').init(app);
    require('./Modules/settings/commonDateFormate/init').init(app);
    require('./Modules/settings/taskPriority/init').init(app);
    require('./Modules/settings/settingMilestone/init').init(app);
    require('./Modules/MediaFiles/init').init(app);
    require("./Modules/SubscriptionPlan/init").init(app);
    require("./Modules/subscription/init").init(app);
    require("./Modules/PlanFeature/init").init(app);
    require("./Modules/Invoice/init").init(app);
    require("./Modules/generateMongoId/init").init(app);
    require("./Modules/UserDashboard/init.js").init(app);
    require("./Modules/Affiliate/init").init(app);
    require("./Modules/OAuth/init.js").init(app);
    require("./Modules/githubOAuth/init.js").init(app);
    require("./Modules/googleOAuth/init.js").init(app);
    require("./Modules/gitlabOAuth/init.js").init(app);
    require("./Modules/Changelog/init.js").init(app);
}

// SET MIDDLEWARE
// require('./Config/setMiddleware.js').setMiddlewareWithC(app);
// require('./Config/setMiddleware.js').setMiddleware(app);
require('./Config/setMiddleware.js').setMiddlewareWithCV2(app);
require('./Config/setMiddleware.js').setMiddlewareV2(app);

/* Settings saved in the database are applied before any module loads, because the
 * storage driver and the AWS clients are chosen at require time. A database that
 * is down is skipped within seconds so the setup page can say so. */
async function applySavedSettings() {
    if (!process.env.MONGODB_URL) return;
    const { checkDb } = require('./Modules/Instance/health.js');
    const db = await checkDb();
    if (!db.ok) { console.error(`instance settings: skipped, ${db.error}`); return; }
    try {
        await require('./Config/instanceSettings.js').loadInstanceSettings(require('./Config/loggerConfig'));
        const { MongoDbCrudOpration } = require('./utils/mongo-handler/mongoQueries');
        const { SCHEMA_TYPE } = require('./Config/schemaType');
        const global = (data, method) => MongoDbCrudOpration(SCHEMA_TYPE.GOLBAL, data, method);
        await require('./migrations/074-mcp-old-defaults-for-existing-installs').holdUntilApplied({ global, SCHEMA_TYPE });
        await require('./migrations/088-taint-routing-off-default-keep-existing').holdUntilApplied({ global, SCHEMA_TYPE });
    } catch (error) {
        console.error(`instance settings: could not load, ${error.message}`);
    }
}

(async () => {
    await applySavedSettings();
    await require('./Modules/Audit/keyGuard').guardAtBoot();
    if (process.env.MONGODB_URL) {
        try { await require('./Config/instanceId').ensureInstanceId(); }
        catch (error) { console.error(`instanceId: ${error.message}`); }
    }
    if (!process.env.STORAGE_TYPE) applyEnvMap({ STORAGE_TYPE: 'wasabi' });
    if (process.env.MONGODB_URL) {
        initializeControllers();
    }

    // Registered outside initializeControllers so the wizard can report a missing database.
    require('./Modules/Setup/init').init(app);

    // SWAGGER CONFIGURATION
    require('./Modules/swaggerAPI/init').init(app, config.APIURL);

    // COMMON CODE 
    require('./Modules/common/init').init(app);

    const { initSocket } = require("./socket/socketinit.js");
    app.get("/health", async (req, res) => {
        const { httpStatus, body } = await getHealth();
        res.status(httpStatus).json(body);
    });
    app.get("/version", (req, res) => res.json(versionBody()));

    fs.watch(__dirname + "/Modules/Template/", (event_type, file_name) => {
        try {
            delete require.cache[require.resolve(__dirname + "/Modules/Template/" + file_name)];
        } catch (error) {
            console.error("ERROR in remove cache", error);
        }
    });

    app.use(require('./Config/spaFallback').spaFallback(path.join(__dirname, './frontend/dist/index.html')));
    app.use(require('./Config/errorHandler').errorHandler());

    if (process.env.MONGODB_URL) {
        await require('./migrations').runMigrationsAtBoot();
    }
    const server = app.listen(config.PORT, () => {
        console.log("Server ready on " + config.PORT);
    });
    require('./Modules/Agents/engine/timeouts').applyServerTimeouts(server);
    require('./Modules/Instance/restart').attach(server);
    initSocket(server);
    require('./Config/brandImages').syncWithBucket().catch((error) => console.error(`instance pictures: not read from the bucket, ${error.message}`));
})();
