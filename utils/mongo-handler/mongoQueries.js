const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { dbCollections } = require('../../Config/collections');
const mongoose = require('mongoose');
const { handleConnection } = require("../../middlewares/mongoConnector/mongoConnection")
const { connections, checkConnectionExists, closeConnection } = require("../../middlewares/mongoConnector/helper")
const { markRetiring, clearRetiring } = require("../../middlewares/mongoConnector/retiring")
const { databaseUrl } = require("./databaseUrl")
const {
    timeSheetSchema,
    historySchema,
    userIdSchema,
    usersSchema,
    adminDetailSchema,
    wasabicredentials,
    ProjectTemplate,
    timeTrackerDownload,
    companies,
    companyProjectTemplate,
    proejctTabComponents,
    projectStatusTemplate,
    taskTypeTemplates,
    taskStatusTemplates,
    temsManagment,
    companyUserSchema,
    rulesSchema,
    estimatedTimeSchema,
    currencyListSchema,
    projectsSchema,
    settingsSchema,
    milestone,
    appsSchema,
    notificationsSchema,
    notificationsSettingsSchema,
    mentionsSchema,
    taskSchema,
    commentSchema,
    mainChatSchema,
    projectRulesSchema,
    subscriptionPlanSchema,
    subscriptionsSchema,
    planFeatureSchema,
    planFeatureDisplaySchema,
    invoiceSchema,
    globalCustomFieldsSchema,
    customFieldsSchema,
    creditNoteSchema,
    sprints,
    folders,
    restrictedExtensions,
    tours,
    preCompaniesSchema,
    bucketSchema,
    globalFilterSchema,
    userAuthSchema,
    resetAttemptSchema,
    sessionsSchema,
    userDashboard,
    referCodeSchema,
    refferalmapping,
    globalSettingsSchema,
    schemaVersionsSchema,
    instanceSettingsSchema,
    webhooksSchema,
    webhookLogsSchema,
    recentVisitsSchema,
    apiTokensSchema,
    apiActivityLogsSchema,
    exportJobsSchema,
    importJobsSchema,
    aiFieldJobsSchema,
    customFieldLinksSchema,
    epicsSchema,
    pagesSchema,
    pageVersionsSchema,
    pageCommentsSchema,
    publicSharesSchema,
    intakeItemsSchema,
    publicShareIndexSchema,
    recurringTasksSchema,
    taskTemplatesSchema,
    viewTemplatesSchema,
    projectSnapshotsSchema,
    everythingViewsSchema,
    goalsSchema,
    whiteboardsSchema,
    remindersSchema,
    generalRemindersSchema,
    generalReminderQueueSchema,
    notesSchema,
    clipsSchema,
    timesheetApprovalSchema,
    billingRatesSchema,
    ssoConfigsSchema,
    auditLogsSchema,
    scimConfigsSchema,
    ptoEntriesSchema,
    portfoliosSchema,
    savedReportsSchema,
    reportSchedulesSchema,
    emailInboxesSchema,
    calendarFeedsSchema,
    automationRulesSchema,
    automationEventLogSchema,
    automationRunsSchema,
    workflowRunsSchema,
    workflowStepRunsSchema,
    workflowApprovalsSchema,
    workflowDefinitionsSchema,
    agentFindingsSchema,
    projectFindingsSchema,
    agentWorkMarksSchema,
    agentsSchema,
    agentRunsSchema,
    agentRevisionsSchema,
    agentSchedulesSchema,
    aiUsageSchema,
    aiReservationsSchema,
    aiReplaysSchema,
    aiAlertsSchema,
    agentProposalsSchema,
    agentStandingApprovalsSchema,
    rolePlaybookOverridesSchema,
    agentSkillsSchema,
    callsSchema,
    integrationConnectionsSchema,
    appConnectionEventsSchema,
    cloudStorageConnectionsSchema,
    formsSchema,
    formSubmissionsSchema,
    projectContractsSchema,
    projectInvoicesSchema,
    knowledgeChunksSchema,
    knowledgeIndexStateSchema,
    knowledgeExclusionsSchema,
    permissionDecisionsSchema,
    cspReportsSchema,
    auditChainHeadsSchema,
    auditChainAnchorsSchema,
    auditChainProgressSchema,
    auditRedactionsSchema,
    auditChainKeySchema,
    egressAllowlistsSchema,
    connectorConnectionsSchema,
    connectorAppsSchema,
    connectorUsageSchema,
    connectorQuotasSchema,
    connectorRegistrationsSchema,
    connectorToolsSchema,
    connectionToolsSchema,
    connectorServersSchema,
    instructionPatternsSchema,
    agentSessionsSchema,
    agentComputersSchema,
    agentTeamsSchema,
    agentSessionEndpointsSchema,
    askThreadsSchema,
    dashboardCardAnswersSchema,
    taskAiValuesSchema,
    aiFeedbackSchema,
    aiEvalRunsSchema,
    assignmentRulesSchema,
    assignmentDecisionsSchema,
    dispatchDecisionsSchema,
    aiProfilesSchema,
    secretsSchema,
    oauthClientsSchema,
    oauthGrantsSchema,
    oauthTokensSchema,
    oauthClientApprovalsSchema,
    storageUsageSchema,
    platformStateSchema,
    platformAuditSchema,
    mailQueueSchema,
    pluginsSchema,
    pluginSettingsSchema,
    pluginHookLogsSchema,
    pluginDataSchema,
    pluginRegistrySchema,
    systemSchema,
    updateHistorySchema
} = require('./createSchema');


exports.checkType = (type) => {
    switch (type) {
        case SCHEMA_TYPE.TASKS:
            return taskSchema
        case SCHEMA_TYPE.TIMESHEET:
            return timeSheetSchema
        case SCHEMA_TYPE.HISTORY:
            return historySchema
        case SCHEMA_TYPE.USERID:
            return userIdSchema
        case SCHEMA_TYPE.USERS:
            return usersSchema
        case SCHEMA_TYPE.ADMIN_DETAIL:
            return adminDetailSchema
        case SCHEMA_TYPE.WASABICREDENTIALS:
            return wasabicredentials
        case SCHEMA_TYPE.PROJECT_MAIN_TEMPLATES:
            return ProjectTemplate
        case SCHEMA_TYPE.TIMETRACKER_DOWNLOAD:
            return timeTrackerDownload
        case SCHEMA_TYPE.COMPANIES:
            return companies
        case SCHEMA_TYPE.PROJECT_TEMPLATES:
            return companyProjectTemplate
        case SCHEMA_TYPE.PROJECT_TAB_COMPONENTS:
            return proejctTabComponents
        case SCHEMA_TYPE.PROJECT_STATUS_TEMPLATES:
            return projectStatusTemplate
        case SCHEMA_TYPE.TASK_TYPE_TEMPLATES:
            return taskTypeTemplates
        case SCHEMA_TYPE.TASK_STATUS_TEMPLATES:
            return taskStatusTemplates
        case SCHEMA_TYPE.TEAMS_MANAGEMENT:
            return temsManagment
        case SCHEMA_TYPE.COMPANY_USERS:
            return companyUserSchema
        case SCHEMA_TYPE.RULES:
            return rulesSchema
        case SCHEMA_TYPE.ESTIMATES_TIME:
            return estimatedTimeSchema
        case SCHEMA_TYPE.CURRENCY_LIST:
            return currencyListSchema
        case SCHEMA_TYPE.PROJECTS:
            return projectsSchema
        case SCHEMA_TYPE.MAIN_CHATS:
            return mainChatSchema
        case SCHEMA_TYPE.SETTINGS:
            return settingsSchema
        case SCHEMA_TYPE.MILESTONE:
            return milestone
        case SCHEMA_TYPE.APPS:
            return appsSchema
        case SCHEMA_TYPE.NOTIFICATIONS:
            return notificationsSchema
        case SCHEMA_TYPE.NOTIFICATIONS_SETTINGS:
            return notificationsSettingsSchema
        case SCHEMA_TYPE.MENTIONS:
            return mentionsSchema
        case SCHEMA_TYPE.COMMON:
            return notificationsSchema
        case SCHEMA_TYPE.COMMENTS:
            return commentSchema
        case SCHEMA_TYPE.PROJECT_RULES:
            return projectRulesSchema
        case SCHEMA_TYPE.SUBSCRIPTIONPLAN:
            return subscriptionPlanSchema
        case SCHEMA_TYPE.PLANFEATURE:
            return planFeatureSchema
        case SCHEMA_TYPE.PLANFEATUREDISPLAY:
            return planFeatureDisplaySchema
        case SCHEMA_TYPE.SUBSCRIPTIONS:
            return subscriptionsSchema
        case SCHEMA_TYPE.INVOICES:
            return invoiceSchema
        case SCHEMA_TYPE.GLOBAL_CUSTOM_FIELDS:
            return globalCustomFieldsSchema
        case SCHEMA_TYPE.CUSTOM_FIELDS:
            return customFieldsSchema
        case SCHEMA_TYPE.CREDITNOTES:
                return creditNoteSchema
        case SCHEMA_TYPE.SPRINTS:
            return sprints
        case SCHEMA_TYPE.FOLDERS:
            return folders
        case SCHEMA_TYPE.RESTRICTED_EXTENSIONS:
            return restrictedExtensions
        case SCHEMA_TYPE.TOURS:
            return tours
        case SCHEMA_TYPE.PRECOMPANIES:
            return preCompaniesSchema
        case SCHEMA_TYPE.BUCKETS:
            return bucketSchema
        case SCHEMA_TYPE.GLOBALFILTER:
            return globalFilterSchema
        case SCHEMA_TYPE.USER_AUTH:
            return userAuthSchema
        case SCHEMA_TYPE.RESET_ATTEMPT:
            return resetAttemptSchema
        case SCHEMA_TYPE.SESSIONS:
            return sessionsSchema
        case SCHEMA_TYPE.USERDASHBOARD:
            return userDashboard
        case SCHEMA_TYPE.REFERCODE:
            return referCodeSchema    
        case SCHEMA_TYPE.REFFERALMAPPING:
            return refferalmapping
        case SCHEMA_TYPE.GLOBALSETTING:
            return globalSettingsSchema
        case SCHEMA_TYPE.SCHEMA_VERSIONS:
            return schemaVersionsSchema
        case SCHEMA_TYPE.INSTANCE_SETTINGS:
            return instanceSettingsSchema
        case SCHEMA_TYPE.WEBHOOKS:
            return webhooksSchema
        case SCHEMA_TYPE.WEBHOOK_LOGS:
            return webhookLogsSchema
        case SCHEMA_TYPE.RECENTVISITS:
            return recentVisitsSchema
        case SCHEMA_TYPE.API_TOKENS:
            return apiTokensSchema
        case SCHEMA_TYPE.API_ACTIVITY_LOGS:
            return apiActivityLogsSchema
        case SCHEMA_TYPE.EXPORT_JOBS:
            return exportJobsSchema
        case SCHEMA_TYPE.IMPORT_JOBS:
            return importJobsSchema
        case SCHEMA_TYPE.AI_FIELD_JOBS:
            return aiFieldJobsSchema
        case SCHEMA_TYPE.CUSTOM_FIELD_LINKS:
            return customFieldLinksSchema
        case SCHEMA_TYPE.EPICS:
            return epicsSchema
        case SCHEMA_TYPE.PAGES:
            return pagesSchema
        case SCHEMA_TYPE.PAGE_VERSIONS:
            return pageVersionsSchema
        case SCHEMA_TYPE.PAGE_COMMENTS:
            return pageCommentsSchema
        case SCHEMA_TYPE.PUBLIC_SHARES:
            return publicSharesSchema
        case SCHEMA_TYPE.INTAKE_ITEMS:
            return intakeItemsSchema
        case SCHEMA_TYPE.PUBLIC_SHARE_INDEX:
            return publicShareIndexSchema
        case SCHEMA_TYPE.RECURRING_TASKS:
            return recurringTasksSchema
        case SCHEMA_TYPE.TASK_TEMPLATES:
            return taskTemplatesSchema
        case SCHEMA_TYPE.VIEW_TEMPLATES:
            return viewTemplatesSchema
        case SCHEMA_TYPE.PROJECT_SNAPSHOTS:
            return projectSnapshotsSchema
        case SCHEMA_TYPE.EVERYTHING_VIEWS:
            return everythingViewsSchema
        case SCHEMA_TYPE.GOALS:
            return goalsSchema
        case SCHEMA_TYPE.WHITEBOARDS:
            return whiteboardsSchema
        case SCHEMA_TYPE.REMINDERS:
            return remindersSchema
        case SCHEMA_TYPE.GENERAL_REMINDERS:
            return generalRemindersSchema
        case SCHEMA_TYPE.GENERAL_REMINDER_QUEUE:
            return generalReminderQueueSchema
        case SCHEMA_TYPE.NOTES:
            return notesSchema
        case SCHEMA_TYPE.CLIPS:
            return clipsSchema
        case SCHEMA_TYPE.TIMESHEET_APPROVAL:
            return timesheetApprovalSchema
        case SCHEMA_TYPE.BILLING_RATES:
            return billingRatesSchema
        case SCHEMA_TYPE.SSO_CONFIGS:
            return ssoConfigsSchema
        case SCHEMA_TYPE.AUDIT_LOGS:
            return auditLogsSchema
        case SCHEMA_TYPE.SCIM_CONFIGS:
            return scimConfigsSchema
        case SCHEMA_TYPE.PTO_ENTRIES:
            return ptoEntriesSchema
        case SCHEMA_TYPE.PORTFOLIOS:
            return portfoliosSchema
        case SCHEMA_TYPE.SAVED_REPORTS:
            return savedReportsSchema
        case SCHEMA_TYPE.REPORT_SCHEDULES:
            return reportSchedulesSchema
        case SCHEMA_TYPE.EMAIL_INBOXES:
            return emailInboxesSchema
        case SCHEMA_TYPE.CALENDAR_FEEDS:
            return calendarFeedsSchema
        case SCHEMA_TYPE.AUTOMATION_RULES:
            return automationRulesSchema
        case SCHEMA_TYPE.AUTOMATION_EVENT_LOG:
            return automationEventLogSchema
        case SCHEMA_TYPE.AUTOMATION_RUNS:
            return automationRunsSchema
        case SCHEMA_TYPE.WORKFLOW_RUNS:
            return workflowRunsSchema
        case SCHEMA_TYPE.WORKFLOW_STEP_RUNS:
            return workflowStepRunsSchema
        case SCHEMA_TYPE.WORKFLOW_APPROVALS:
            return workflowApprovalsSchema
        case SCHEMA_TYPE.WORKFLOW_DEFINITIONS:
            return workflowDefinitionsSchema
        case SCHEMA_TYPE.AGENT_FINDINGS:
            return agentFindingsSchema
        case SCHEMA_TYPE.PROJECT_FINDINGS:
            return projectFindingsSchema
        case SCHEMA_TYPE.AGENT_WORK_MARKS:
            return agentWorkMarksSchema
        case SCHEMA_TYPE.AGENTS:
            return agentsSchema
        case SCHEMA_TYPE.AGENT_RUNS:
            return agentRunsSchema
        case SCHEMA_TYPE.AGENT_REVISIONS:
            return agentRevisionsSchema
        case SCHEMA_TYPE.AGENT_SCHEDULES:
            return agentSchedulesSchema
        case SCHEMA_TYPE.AI_USAGE:
            return aiUsageSchema
        case SCHEMA_TYPE.AI_REPLAYS:
            return aiReplaysSchema
        case SCHEMA_TYPE.AI_RESERVATIONS:
            return aiReservationsSchema
        case SCHEMA_TYPE.AI_ALERTS:
            return aiAlertsSchema
        case SCHEMA_TYPE.AGENT_PROPOSALS:
            return agentProposalsSchema
        case SCHEMA_TYPE.AGENT_STANDING_APPROVALS:
            return agentStandingApprovalsSchema
        case SCHEMA_TYPE.AGENT_SKILLS:
            return agentSkillsSchema
        case SCHEMA_TYPE.ROLE_PLAYBOOK_OVERRIDES:
            return rolePlaybookOverridesSchema
        case SCHEMA_TYPE.CALLS:
            return callsSchema
        case SCHEMA_TYPE.INTEGRATION_CONNECTIONS:
            return integrationConnectionsSchema
        case SCHEMA_TYPE.APP_CONNECTION_EVENTS:
            return appConnectionEventsSchema
        case SCHEMA_TYPE.CLOUD_STORAGE_CONNECTIONS:
            return cloudStorageConnectionsSchema
        case SCHEMA_TYPE.FORMS:
            return formsSchema
        case SCHEMA_TYPE.FORM_SUBMISSIONS:
            return formSubmissionsSchema
        case SCHEMA_TYPE.PROJECT_CONTRACTS:
            return projectContractsSchema
        case SCHEMA_TYPE.PROJECT_INVOICES:
            return projectInvoicesSchema
        case SCHEMA_TYPE.KNOWLEDGE_CHUNKS:
            return knowledgeChunksSchema
        case SCHEMA_TYPE.KNOWLEDGE_INDEX_STATE:
            return knowledgeIndexStateSchema
        case SCHEMA_TYPE.KNOWLEDGE_EXCLUSIONS:
            return knowledgeExclusionsSchema
        case SCHEMA_TYPE.PERMISSION_DECISIONS:
            return permissionDecisionsSchema
        case SCHEMA_TYPE.CSP_REPORTS:
            return cspReportsSchema
        case SCHEMA_TYPE.AUDIT_CHAIN_HEADS:
            return auditChainHeadsSchema
        case SCHEMA_TYPE.AUDIT_CHAIN_ANCHORS:
            return auditChainAnchorsSchema
        case SCHEMA_TYPE.AUDIT_CHAIN_PROGRESS:
            return auditChainProgressSchema
        case SCHEMA_TYPE.AUDIT_REDACTIONS:
            return auditRedactionsSchema
        case SCHEMA_TYPE.AUDIT_CHAIN_KEY:
            return auditChainKeySchema
        case SCHEMA_TYPE.EGRESS_ALLOWLISTS:
            return egressAllowlistsSchema
        case SCHEMA_TYPE.CONNECTOR_CONNECTIONS:
            return connectorConnectionsSchema
        case SCHEMA_TYPE.CONNECTOR_APPS:
            return connectorAppsSchema
        case SCHEMA_TYPE.CONNECTOR_USAGE:
            return connectorUsageSchema
        case SCHEMA_TYPE.CONNECTOR_QUOTAS:
            return connectorQuotasSchema
        case SCHEMA_TYPE.CONNECTOR_REGISTRATIONS:
            return connectorRegistrationsSchema
        case SCHEMA_TYPE.CONNECTOR_TOOLS:
            return connectorToolsSchema
        case SCHEMA_TYPE.CONNECTION_TOOLS:
            return connectionToolsSchema
        case SCHEMA_TYPE.CONNECTOR_SERVERS:
            return connectorServersSchema
        case SCHEMA_TYPE.INSTRUCTION_PATTERNS:
            return instructionPatternsSchema
        case SCHEMA_TYPE.AGENT_SESSIONS:
            return agentSessionsSchema
        case SCHEMA_TYPE.AGENT_COMPUTERS:
            return agentComputersSchema
        case SCHEMA_TYPE.AGENT_TEAMS:
            return agentTeamsSchema
        case SCHEMA_TYPE.AGENT_SESSION_ENDPOINTS:
            return agentSessionEndpointsSchema
        case SCHEMA_TYPE.ASK_THREADS:
            return askThreadsSchema
        case SCHEMA_TYPE.DASHBOARD_CARD_ANSWERS:
            return dashboardCardAnswersSchema
        case SCHEMA_TYPE.TASK_AI_VALUES:
            return taskAiValuesSchema
        case SCHEMA_TYPE.AI_FEEDBACK:
            return aiFeedbackSchema
        case SCHEMA_TYPE.AI_EVAL_RUNS:
            return aiEvalRunsSchema
        case SCHEMA_TYPE.ASSIGNMENT_RULES:
            return assignmentRulesSchema
        case SCHEMA_TYPE.ASSIGNMENT_DECISIONS:
            return assignmentDecisionsSchema
        case SCHEMA_TYPE.DISPATCH_DECISIONS:
            return dispatchDecisionsSchema
        case SCHEMA_TYPE.AI_PROFILES:
            return aiProfilesSchema
        case SCHEMA_TYPE.SECRETS:
            return secretsSchema
        case SCHEMA_TYPE.OAUTH_CLIENTS:
            return oauthClientsSchema
        case SCHEMA_TYPE.OAUTH_GRANTS:
            return oauthGrantsSchema
        case SCHEMA_TYPE.OAUTH_TOKENS:
            return oauthTokensSchema
        case SCHEMA_TYPE.OAUTH_CLIENT_APPROVALS:
            return oauthClientApprovalsSchema
        case SCHEMA_TYPE.STORAGE_USAGE:
            return storageUsageSchema
        case SCHEMA_TYPE.PLATFORM_STATE:
            return platformStateSchema
        case SCHEMA_TYPE.PLATFORM_AUDIT:
            return platformAuditSchema
        case SCHEMA_TYPE.MAIL_QUEUE:
            return mailQueueSchema
        case SCHEMA_TYPE.PLUGINS:
            return pluginsSchema
        case SCHEMA_TYPE.PLUGIN_SETTINGS:
            return pluginSettingsSchema
        case SCHEMA_TYPE.PLUGIN_HOOK_LOGS:
            return pluginHookLogsSchema
        case SCHEMA_TYPE.PLUGIN_DATA:
            return pluginDataSchema
        case SCHEMA_TYPE.PLUGIN_REGISTRY:
            return pluginRegistrySchema
        case SCHEMA_TYPE.SYSTEM:
            return systemSchema
        case SCHEMA_TYPE.UPDATE_HISTORY:
            return updateHistorySchema
        default:
            return ""
    }
}
exports.tableType = (type) => {
    switch (type) {
        case SCHEMA_TYPE.TASKS:
            return `${dbCollections.TASKS}`
        case SCHEMA_TYPE.TIMESHEET:
            return `${dbCollections.TIMESHEET}`
        case SCHEMA_TYPE.HISTORY:
            return `${dbCollections.HISTORY}`
        case SCHEMA_TYPE.USERID:
            return `${dbCollections.USERID}`
        case SCHEMA_TYPE.USERS:
            return `${dbCollections.USERS}`
        case SCHEMA_TYPE.ADMIN_DETAIL:
            return `${dbCollections.ADMIN_DETAIL}`
        case SCHEMA_TYPE.WASABICREDENTIALS:
            return `${dbCollections.WASABICREDENTIALS}`
        case SCHEMA_TYPE.PROJECT_MAIN_TEMPLATES:
            return `${dbCollections.PROJECT_MAIN_TEMPLATES}`
        case SCHEMA_TYPE.TIMETRACKER_DOWNLOAD:
            return `${dbCollections.TIMETRACKER_DOWNLOAD}`
        case SCHEMA_TYPE.COMPANIES:
            return `${dbCollections.COMPANIES}`
        case SCHEMA_TYPE.PROJECT_TEMPLATES:
            return `${dbCollections.PROJECT_TEMPLATES}`
        case SCHEMA_TYPE.PROJECT_TAB_COMPONENTS:
            return `${dbCollections.PROJECT_TAB_COMPONENTS}`
        case SCHEMA_TYPE.PROJECT_STATUS_TEMPLATES:
            return `${dbCollections.PROJECT_STATUS_TEMPLATES}`
        case SCHEMA_TYPE.TASK_TYPE_TEMPLATES:
            return `${dbCollections.TASK_TYPE_TEMPLATES}`
        case SCHEMA_TYPE.TASK_STATUS_TEMPLATES:
            return `${dbCollections.TASK_STATUS_TEMPLATES}`
        case SCHEMA_TYPE.TEAMS_MANAGEMENT:
            return `${dbCollections.TEAMS_MANAGEMENT}`
        case SCHEMA_TYPE.COMPANY_USERS:
            return `${dbCollections.COMPANY_USERS}`
        case SCHEMA_TYPE.RULES:
            return `${dbCollections.RULES}`
        case SCHEMA_TYPE.ESTIMATES_TIME:
            return `${dbCollections.ESTIMATED_TIME}`
        case SCHEMA_TYPE.CURRENCY_LIST:
            return `${dbCollections.CURRENCY_LIST}`
        case SCHEMA_TYPE.PROJECTS:
            return `${dbCollections.PROJECTS}`
        case SCHEMA_TYPE.MAIN_CHATS:
            return `${dbCollections.MAIN_CHATS}`
        case SCHEMA_TYPE.SETTINGS:
            return `${dbCollections.SETTINGS}`
        case SCHEMA_TYPE.MILESTONE:
            return `${dbCollections.MILESTONE}`
        case SCHEMA_TYPE.APPS:
            return `${dbCollections.APPS}`
        case SCHEMA_TYPE.NOTIFICATIONS:
            return `${dbCollections.NOTIFICATIONS}`
        case SCHEMA_TYPE.NOTIFICATIONS_SETTINGS:
            return `${dbCollections.NOTIFICATIONS_SETTINGS}`
        case SCHEMA_TYPE.MENTIONS:
            return `${dbCollections.MENTIONS}`
        case SCHEMA_TYPE.COMPANY_NOTIFICATIONS:
            return `${dbCollections.NOTIFICATIONS}`
        case SCHEMA_TYPE.COMMON:
            return `${dbCollections.COMMON}`
        case SCHEMA_TYPE.COMMENTS:
            return `${dbCollections.COMMENTS}`
        case SCHEMA_TYPE.PROJECT_RULES:
            return `${SCHEMA_TYPE.PROJECT_RULES}`
        case SCHEMA_TYPE.SUBSCRIPTIONPLAN:
                return `${dbCollections.SUBSCRIPTIONPLAN}`
        case SCHEMA_TYPE.PLANFEATURE:
            return `${dbCollections.PLANFEATURE}`
        case SCHEMA_TYPE.PLANFEATUREDISPLAY:
            return `${dbCollections.PLANFEATUREDISPLAY}`
        case SCHEMA_TYPE.SUBSCRIPTIONS:
            return `${dbCollections.SUBSCRIPTIONS}`
        case SCHEMA_TYPE.INVOICES:
                return `${dbCollections.INVOICES}`
        case SCHEMA_TYPE.CUSTOM_FIELDS:
            return `${dbCollections.CUSTOM_FIELDS}`
        case SCHEMA_TYPE.CREDITNOTES:
            return `${dbCollections.CREDITNOTES}`
        case SCHEMA_TYPE.SPRINTS:
            return `${dbCollections.SPRINTS}`
        case SCHEMA_TYPE.FOLDERS:
            return `${dbCollections.FOLDERS}`
        case SCHEMA_TYPE.RESTRICTED_EXTENSIONS:
            return `${SCHEMA_TYPE.RESTRICTED_EXTENSIONS}`
        case SCHEMA_TYPE.TOURS:
            return `${SCHEMA_TYPE.TOURS}`
        case SCHEMA_TYPE.PRECOMPANIES:
            return `${dbCollections.PRECOMPANIES}`
        case SCHEMA_TYPE.GLOBAL_CUSTOM_FIELDS:
            return `${dbCollections.CUSTOM_FIELDS}`
        case SCHEMA_TYPE.BUCKETS:
            return `${dbCollections.BUCKETS}`
        case SCHEMA_TYPE.GLOBALFILTER:
            return `${dbCollections.GLOBALFILTER}`
        case SCHEMA_TYPE.USER_AUTH:
            return `${dbCollections.USER_AUTH}`
        case SCHEMA_TYPE.RESET_ATTEMPT:
            return `${dbCollections.RESET_ATTEMPT}`
        case SCHEMA_TYPE.SESSIONS:
            return `${dbCollections.SESSIONS}`
        case SCHEMA_TYPE.USERDASHBOARD:
            return `${dbCollections.USERDASHBOARD}`
        case SCHEMA_TYPE.REFERCODE:
            return `${dbCollections.REFERCODE}`    
        case SCHEMA_TYPE.REFFERALMAPPING:
            return `${dbCollections.REFFERALMAPPING}`   
        case SCHEMA_TYPE.GLOBALSETTING:
                return `${dbCollections.GLOBALSETTING}`
        case SCHEMA_TYPE.SCHEMA_VERSIONS:
                return `${dbCollections.SCHEMA_VERSIONS}`
        case SCHEMA_TYPE.INSTANCE_SETTINGS:
                return `${dbCollections.INSTANCE_SETTINGS}`
        case SCHEMA_TYPE.WEBHOOKS:
                return `${dbCollections.WEBHOOKS}`
        case SCHEMA_TYPE.WEBHOOK_LOGS:
                return `${dbCollections.WEBHOOK_LOGS}`
        case SCHEMA_TYPE.RECENTVISITS:
                return `${dbCollections.RECENTVISITS}`
        case SCHEMA_TYPE.API_TOKENS:
                return `${dbCollections.API_TOKENS}`
        case SCHEMA_TYPE.API_ACTIVITY_LOGS:
                return `${dbCollections.API_ACTIVITY_LOGS}`
        case SCHEMA_TYPE.EXPORT_JOBS:
                return `${dbCollections.EXPORT_JOBS}`
        case SCHEMA_TYPE.IMPORT_JOBS:
                return `${dbCollections.IMPORT_JOBS}`
        case SCHEMA_TYPE.AI_FIELD_JOBS:
                return `${dbCollections.AI_FIELD_JOBS}`
        case SCHEMA_TYPE.CUSTOM_FIELD_LINKS:
                return `${dbCollections.CUSTOM_FIELD_LINKS}`
        case SCHEMA_TYPE.EPICS:
                return `${dbCollections.EPICS}`
        case SCHEMA_TYPE.PAGES:
                return `${dbCollections.PAGES}`
        case SCHEMA_TYPE.PAGE_VERSIONS:
                return `${dbCollections.PAGE_VERSIONS}`
        case SCHEMA_TYPE.PAGE_COMMENTS:
                return `${dbCollections.PAGE_COMMENTS}`
        case SCHEMA_TYPE.PUBLIC_SHARES:
                return `${dbCollections.PUBLIC_SHARES}`
        case SCHEMA_TYPE.INTAKE_ITEMS:
                return `${dbCollections.INTAKE_ITEMS}`
        case SCHEMA_TYPE.PUBLIC_SHARE_INDEX:
                return `${dbCollections.PUBLIC_SHARE_INDEX}`
        case SCHEMA_TYPE.RECURRING_TASKS:
                return `${dbCollections.RECURRING_TASKS}`
        case SCHEMA_TYPE.TASK_TEMPLATES:
                return `${dbCollections.TASK_TEMPLATES}`
        case SCHEMA_TYPE.VIEW_TEMPLATES:
                return `${dbCollections.VIEW_TEMPLATES}`
        case SCHEMA_TYPE.PROJECT_SNAPSHOTS:
                return `${dbCollections.PROJECT_SNAPSHOTS}`
        case SCHEMA_TYPE.EVERYTHING_VIEWS:
                return `${dbCollections.EVERYTHING_VIEWS}`
        case SCHEMA_TYPE.GOALS:
                return `${dbCollections.GOALS}`
        case SCHEMA_TYPE.WHITEBOARDS:
                return `${dbCollections.WHITEBOARDS}`
        case SCHEMA_TYPE.REMINDERS:
                return `${dbCollections.REMINDERS}`
        case SCHEMA_TYPE.GENERAL_REMINDERS:
                return `${dbCollections.GENERAL_REMINDERS}`
        case SCHEMA_TYPE.GENERAL_REMINDER_QUEUE:
                return `${dbCollections.GENERAL_REMINDER_QUEUE}`
        case SCHEMA_TYPE.NOTES:
                return `${dbCollections.NOTES}`
        case SCHEMA_TYPE.CLIPS:
                return `${dbCollections.CLIPS}`
        case SCHEMA_TYPE.TIMESHEET_APPROVAL:
                return `${dbCollections.TIMESHEET_APPROVAL}`
        case SCHEMA_TYPE.BILLING_RATES:
                return `${dbCollections.BILLING_RATES}`
        case SCHEMA_TYPE.SSO_CONFIGS:
                return `${dbCollections.SSO_CONFIGS}`
        case SCHEMA_TYPE.AUDIT_LOGS:
                return `${dbCollections.AUDIT_LOGS}`
        case SCHEMA_TYPE.SCIM_CONFIGS:
                return `${dbCollections.SCIM_CONFIGS}`
        case SCHEMA_TYPE.PTO_ENTRIES:
                return `${dbCollections.PTO_ENTRIES}`
        case SCHEMA_TYPE.PORTFOLIOS:
                return `${dbCollections.PORTFOLIOS}`
        case SCHEMA_TYPE.SAVED_REPORTS:
                return `${dbCollections.SAVED_REPORTS}`
        case SCHEMA_TYPE.REPORT_SCHEDULES:
                return `${dbCollections.REPORT_SCHEDULES}`
        case SCHEMA_TYPE.EMAIL_INBOXES:
                return `${dbCollections.EMAIL_INBOXES}`
        case SCHEMA_TYPE.CALENDAR_FEEDS:
                return `${dbCollections.CALENDAR_FEEDS}`
        case SCHEMA_TYPE.AUTOMATION_RULES:
                return `${dbCollections.AUTOMATION_RULES}`
        case SCHEMA_TYPE.AUTOMATION_EVENT_LOG:
                return `${dbCollections.AUTOMATION_EVENT_LOG}`
        case SCHEMA_TYPE.AUTOMATION_RUNS:
                return `${dbCollections.AUTOMATION_RUNS}`
        case SCHEMA_TYPE.WORKFLOW_RUNS:
                return `${dbCollections.WORKFLOW_RUNS}`
        case SCHEMA_TYPE.WORKFLOW_STEP_RUNS:
                return `${dbCollections.WORKFLOW_STEP_RUNS}`
        case SCHEMA_TYPE.WORKFLOW_APPROVALS:
                return `${dbCollections.WORKFLOW_APPROVALS}`
        case SCHEMA_TYPE.WORKFLOW_DEFINITIONS:
                return `${dbCollections.WORKFLOW_DEFINITIONS}`
        case SCHEMA_TYPE.AGENT_FINDINGS:
                return `${dbCollections.AGENT_FINDINGS}`
        case SCHEMA_TYPE.PROJECT_FINDINGS:
                return `${dbCollections.PROJECT_FINDINGS}`
        case SCHEMA_TYPE.AGENT_WORK_MARKS:
                return `${dbCollections.AGENT_WORK_MARKS}`
        case SCHEMA_TYPE.AGENTS:
                return `${dbCollections.AGENTS}`
        case SCHEMA_TYPE.AGENT_RUNS:
                return `${dbCollections.AGENT_RUNS}`
        case SCHEMA_TYPE.AGENT_REVISIONS:
                return `${dbCollections.AGENT_REVISIONS}`
        case SCHEMA_TYPE.AGENT_SCHEDULES:
                return `${dbCollections.AGENT_SCHEDULES}`
        case SCHEMA_TYPE.AI_USAGE:
                return `${dbCollections.AI_USAGE}`
        case SCHEMA_TYPE.AI_REPLAYS:
                return `${dbCollections.AI_REPLAYS}`
        case SCHEMA_TYPE.AI_RESERVATIONS:
                return `${dbCollections.AI_RESERVATIONS}`
        case SCHEMA_TYPE.AI_ALERTS:
                return `${dbCollections.AI_ALERTS}`
        case SCHEMA_TYPE.AGENT_PROPOSALS:
                return `${dbCollections.AGENT_PROPOSALS}`
        case SCHEMA_TYPE.AGENT_STANDING_APPROVALS:
                return `${dbCollections.AGENT_STANDING_APPROVALS}`
        case SCHEMA_TYPE.AGENT_SKILLS:
                return `${dbCollections.AGENT_SKILLS}`
        case SCHEMA_TYPE.ROLE_PLAYBOOK_OVERRIDES:
                return `${dbCollections.ROLE_PLAYBOOK_OVERRIDES}`
        case SCHEMA_TYPE.CALLS:
                return `${dbCollections.CALLS}`
        case SCHEMA_TYPE.INTEGRATION_CONNECTIONS:
                return `${dbCollections.INTEGRATION_CONNECTIONS}`
        case SCHEMA_TYPE.APP_CONNECTION_EVENTS:
                return `${dbCollections.APP_CONNECTION_EVENTS}`
        case SCHEMA_TYPE.CLOUD_STORAGE_CONNECTIONS:
                return `${dbCollections.CLOUD_STORAGE_CONNECTIONS}`
        case SCHEMA_TYPE.FORMS:
                return `${dbCollections.FORMS}`
        case SCHEMA_TYPE.FORM_SUBMISSIONS:
                return `${dbCollections.FORM_SUBMISSIONS}`
        case SCHEMA_TYPE.PROJECT_CONTRACTS:
                return `${dbCollections.PROJECT_CONTRACTS}`
        case SCHEMA_TYPE.PROJECT_INVOICES:
                return `${dbCollections.PROJECT_INVOICES}`
        case SCHEMA_TYPE.KNOWLEDGE_CHUNKS:
                return `${dbCollections.KNOWLEDGE_CHUNKS}`
        case SCHEMA_TYPE.KNOWLEDGE_INDEX_STATE:
                return `${dbCollections.KNOWLEDGE_INDEX_STATE}`
        case SCHEMA_TYPE.KNOWLEDGE_EXCLUSIONS:
                return `${dbCollections.KNOWLEDGE_EXCLUSIONS}`
        case SCHEMA_TYPE.PERMISSION_DECISIONS:
                return `${dbCollections.PERMISSION_DECISIONS}`
        case SCHEMA_TYPE.CSP_REPORTS:
                return `${dbCollections.CSP_REPORTS}`
        case SCHEMA_TYPE.AUDIT_CHAIN_HEADS:
                return `${dbCollections.AUDIT_CHAIN_HEADS}`
        case SCHEMA_TYPE.AUDIT_CHAIN_ANCHORS:
                return `${dbCollections.AUDIT_CHAIN_ANCHORS}`
        case SCHEMA_TYPE.AUDIT_CHAIN_PROGRESS:
                return `${dbCollections.AUDIT_CHAIN_PROGRESS}`
        case SCHEMA_TYPE.AUDIT_REDACTIONS:
                return `${dbCollections.AUDIT_REDACTIONS}`
        case SCHEMA_TYPE.AUDIT_CHAIN_KEY:
                return `${dbCollections.AUDIT_CHAIN_KEY}`
        case SCHEMA_TYPE.EGRESS_ALLOWLISTS:
                return `${dbCollections.EGRESS_ALLOWLISTS}`
        case SCHEMA_TYPE.CONNECTOR_CONNECTIONS:
                return `${dbCollections.CONNECTOR_CONNECTIONS}`
        case SCHEMA_TYPE.CONNECTOR_APPS:
                return `${dbCollections.CONNECTOR_APPS}`
        case SCHEMA_TYPE.CONNECTOR_USAGE:
                return `${dbCollections.CONNECTOR_USAGE}`
        case SCHEMA_TYPE.CONNECTOR_QUOTAS:
                return `${dbCollections.CONNECTOR_QUOTAS}`
        case SCHEMA_TYPE.CONNECTOR_REGISTRATIONS:
                return `${dbCollections.CONNECTOR_REGISTRATIONS}`
        case SCHEMA_TYPE.CONNECTOR_TOOLS:
                return `${dbCollections.CONNECTOR_TOOLS}`
        case SCHEMA_TYPE.CONNECTION_TOOLS:
                return `${dbCollections.CONNECTION_TOOLS}`
        case SCHEMA_TYPE.CONNECTOR_SERVERS:
                return `${dbCollections.CONNECTOR_SERVERS}`
        case SCHEMA_TYPE.INSTRUCTION_PATTERNS:
                return `${dbCollections.INSTRUCTION_PATTERNS}`
        case SCHEMA_TYPE.AGENT_SESSIONS:
                return `${dbCollections.AGENT_SESSIONS}`
        case SCHEMA_TYPE.AGENT_COMPUTERS:
                return `${dbCollections.AGENT_COMPUTERS}`
        case SCHEMA_TYPE.AGENT_TEAMS:
                return `${dbCollections.AGENT_TEAMS}`
        case SCHEMA_TYPE.AGENT_SESSION_ENDPOINTS:
                return `${dbCollections.AGENT_SESSION_ENDPOINTS}`
        case SCHEMA_TYPE.ASK_THREADS:
                return `${dbCollections.ASK_THREADS}`
        case SCHEMA_TYPE.DASHBOARD_CARD_ANSWERS:
                return `${dbCollections.DASHBOARD_CARD_ANSWERS}`
        case SCHEMA_TYPE.TASK_AI_VALUES:
                return `${dbCollections.TASK_AI_VALUES}`
        case SCHEMA_TYPE.AI_FEEDBACK:
                return `${dbCollections.AI_FEEDBACK}`
        case SCHEMA_TYPE.AI_EVAL_RUNS:
                return `${dbCollections.AI_EVAL_RUNS}`
        case SCHEMA_TYPE.ASSIGNMENT_RULES:
                return `${dbCollections.ASSIGNMENT_RULES}`
        case SCHEMA_TYPE.ASSIGNMENT_DECISIONS:
                return `${dbCollections.ASSIGNMENT_DECISIONS}`
        case SCHEMA_TYPE.DISPATCH_DECISIONS:
                return `${dbCollections.DISPATCH_DECISIONS}`
        case SCHEMA_TYPE.AI_PROFILES:
                return `${dbCollections.AI_PROFILES}`
        case SCHEMA_TYPE.SECRETS:
                return `${dbCollections.SECRETS}`
        case SCHEMA_TYPE.OAUTH_CLIENTS:
                return `${dbCollections.OAUTH_CLIENTS}`
        case SCHEMA_TYPE.OAUTH_GRANTS:
                return `${dbCollections.OAUTH_GRANTS}`
        case SCHEMA_TYPE.OAUTH_TOKENS:
                return `${dbCollections.OAUTH_TOKENS}`
        case SCHEMA_TYPE.OAUTH_CLIENT_APPROVALS:
                return `${dbCollections.OAUTH_CLIENT_APPROVALS}`
        case SCHEMA_TYPE.STORAGE_USAGE:
                return `${dbCollections.STORAGE_USAGE}`
        case SCHEMA_TYPE.PLATFORM_STATE:
                return `${dbCollections.PLATFORM_STATE}`
        case SCHEMA_TYPE.PLATFORM_AUDIT:
                return `${dbCollections.PLATFORM_AUDIT}`
        case SCHEMA_TYPE.MAIL_QUEUE:
                return `${dbCollections.MAIL_QUEUE}`
        case SCHEMA_TYPE.PLUGINS:
                return `${dbCollections.PLUGINS}`
        case SCHEMA_TYPE.PLUGIN_SETTINGS:
                return `${dbCollections.PLUGIN_SETTINGS}`
        case SCHEMA_TYPE.PLUGIN_HOOK_LOGS:
                return `${dbCollections.PLUGIN_HOOK_LOGS}`
        case SCHEMA_TYPE.PLUGIN_DATA:
                return `${dbCollections.PLUGIN_DATA}`
        case SCHEMA_TYPE.PLUGIN_REGISTRY:
                return `${dbCollections.PLUGIN_REGISTRY}`
        case SCHEMA_TYPE.SYSTEM:
                return `${dbCollections.SYSTEM}`
        case SCHEMA_TYPE.UPDATE_HISTORY:
                return `${dbCollections.UPDATE_HISTORY}`
        default:
            return ""
    }
}

/* connection.model() given a collection name compiles a fresh model on every call, and each
 * compile fires an unawaited createCollection + createIndexes: every query also wrote to its
 * database, and one of those writes landing after a dropDatabase recreated the database.
 * Keyed by schema too, because two schema types share the customField collection. */
const compiledModels = new WeakMap();

const compiledModel = (database, table, schema) => {
    if (!compiledModels.has(database)) compiledModels.set(database, new Map());
    const bySchema = compiledModels.get(database);
    if (!bySchema.has(schema)) bySchema.set(schema, new Map());
    const byTable = bySchema.get(schema);
    if (!byTable.has(table)) byTable.set(table, database.model(table, schema, table));
    return byTable.get(table);
};

const modelsOn = (database) => [...(compiledModels.get(database) || new Map()).values()].flatMap((byTable) => [...byTable.values()]);

const settleSchemaInit = async (database) => {
    let settled = 0;
    while (modelsOn(database).length > settled) {
        const models = modelsOn(database);
        settled = models.length;
        await Promise.allSettled(models.map((model) => model.init()));
    }
};

/* Refuses new connections to the company from the start, then retires the pooled one, so neither
 * a request arriving mid-deletion nor a schema init the pool started can reach the database after
 * the drop. A dedicated connection drops it: mongoose.connect would open the process-wide default
 * connection, which refuses to reopen for a second company once active. */
exports.dropCompanyDatabase = async (companyId) => {
    markRetiring(companyId);
    try {
        const pooled = checkConnectionExists({ connections, db: companyId });
        if (pooled) {
            await settleSchemaInit(pooled.connection);
            closeConnection(companyId);
        }
        const connection = await mongoose.createConnection(databaseUrl(process.env.MONGODB_URL, companyId)).asPromise();
        try {
            await connection.dropDatabase();
        } finally {
            await connection.close();
        }
    } catch (error) {
        clearRetiring(companyId);
        throw error;
    }
};

/**
 * MongoDb CrudOpration Insert, Update, Delete
 * @param {Object} Data - Object Which Contain SchemaType And Data Array Which is need to perform opration in db
 * @param {String} CompanyId - Company Id In which Task Is Created
 * @param {Object} Method - Mongodb Method Which is needed to perform
 * @returns {Promise<String>} A Promise that resolves with the Response from db.
 *                            Rejects with an error message if any issues occur during the Process.
 */
const TASK_WRITES = ['findOneAndUpdate', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndReplace', 'replaceOne'];
/* Mongoose drops an undefined id from a filter, so a write whose filter reads { _id: undefined } would land on the first task. */
const namesNoTask = (filter) => filter && typeof filter === 'object' && !Array.isArray(filter) && Object.hasOwn(filter, '_id') && (filter._id === undefined || filter._id === null || filter._id === '');

exports.MongoDbCrudOpration = (companyId, data, method) => {
    return new Promise(async (resolve, reject) => {
        try {
            if (data && data.type === SCHEMA_TYPE.TASKS && TASK_WRITES.includes(method) && Array.isArray(data.data) && namesNoTask(data.data[0])) {
                reject(new Error('A task write must name the task: the filter has an empty _id.'));
                return;
            }
            var res = await handleConnection(companyId)
            if (res?.status) {
                let { database } = res
                if (data.type === undefined || data.data === undefined) {
                    reject("Type and data is required in data")
                    return;
                }
                let table = this.tableType(data.type)
                var myVariable = this.checkType(data.type)
                if (method === 'save') {
                    const Model = compiledModel(database, table, myVariable);
                    const newDocument = new Model(data.data);
                    newDocument.save().then((res) => {
                        resolve(res)
                    }).catch((err) => {
                        reject(err)
                    });
                }
                else if (method === 'createIndex') {
                    const model = compiledModel(database, table, myVariable)
                    model.collection.createIndex(...data.data).then(resolve).catch(reject)
                }
                else if (method === 'dropIndex') {
                    const model = compiledModel(database, table, myVariable)
                    model.collection.dropIndex(...data.data).then(resolve).catch(reject)
                }
                else if (method == "find") {
                    const model = compiledModel(database, table, myVariable)
                    model[method].apply(model, data.data).then((res) => {
                        resolve(res)
                    }).catch((err) => {
                        reject(err)
                    })
                }
                else {
                    const model = compiledModel(database, table, myVariable)
                    model[method].apply(model, data.data).then((res) => {
                        resolve(res)
                    }).catch((err) => {
                        reject(err)
                    })
                }
            } else {
                reject({ message: res?.statusText, status: false })
            }
        } catch (error) {
            reject(error)
        }
    })
}



/**
 * 
 * @param {*} id - Id which we want to check if it is valid mongo id
 * @returns - true or false if it is mongo id then true otherwise false
 */
exports.validateObjectId = (id) => {
    return /^[0-9a-fA-F]{24}$/.test(id); // Example for MongoDB ObjectId
};