import { timeTrackingGuard } from '@/plugins/timeTracking';
import CustomFieldRouter from "../../plugins/customFieldView/router.js";
export default [
    {
        path: '/:cid/settings',
        redirect: { name: 'Setting' },
        name: "Settings",
        meta: {
            title: "Settings",
            requiresAuth: true
        },
        component: () => import(/* webpackChunkName: Settings */ '@/views/Settings/SettingsShell.vue'),
        children: [
            {
                path: "setting",
                name: "Setting",
                meta: {
                    title: "Settings",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Settings */ '@/views/Settings/Setting/Setting.vue')
            },
            
            ...CustomFieldRouter,
            {
                path: "language",
                name: "LanguageRegion",
                meta: {
                    title: "Language & Region",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: LanguageRegion */ '@/views/Settings/Language/Language.vue')
            },
            {
                path: "plan",
                name: "PlanUsage",
                meta: {
                    title: "Plan & usage",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: "PlanUsage" */ '@/views/Settings/Plan/PlanUsage.vue')
            },
            {
                path: "members",
                name: "Members",
                meta: {
                    title: "Members",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Members */ '@/views/Settings/Members/Members.vue')
            },
            {
                path: "sso",
                name: "SsoSettings",
                meta: {
                    title: "SSO",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: SsoSettings */ '@/views/Settings/Sso/SsoSettings.vue')
            },
            {
                path: "audit-logs",
                name: "AuditLog",
                meta: {
                    title: "Audit Log",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: AuditLog */ '@/views/Settings/Audit/AuditLog.vue')
            },
            {
                path: "scim",
                name: "ScimSettings",
                meta: {
                    title: "SCIM",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: ScimSettings */ '@/views/Settings/Scim/ScimSettings.vue')
            },
            {
                path: "agent-clients",
                name: "AgentClients",
                meta: {
                    title: "Agent clients",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: "AgentClients" */ '@/views/Settings/AgentClients/AgentClients.vue')
            },
            {
                path: "time-off",
                name: "TimeOff",
                meta: {
                    title: "Time Off",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: TimeOff */ '@/views/Settings/TimeOff/TimeOff.vue')
            },
            {
                path: "teams",
                name: "Teams",
                meta: {
                    title: "Teams",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Teams */ '@/views/Settings/Teams/Teams.vue')
            },
            {
                path: "projects",
                name: "Settings-Projects",
                meta: {
                    title: "Projects",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Projects */ '@/views/Settings/Projects/Projects.vue')
            },
            {
                path: "import-export",
                name: "ImportExport",
                meta: {
                    title: "Import & export",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: ImportExport */ '@/views/Settings/ImportExport/ImportExport.vue')
            },
            {
                path: "template",
                name: "Template",
                meta: {
                    title: "Templates",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Template */ '@/views/Settings/Template/Template.vue')
            },
            {
                path: "task-templates",
                name: "TaskTemplates",
                meta: {
                    title: "Task templates",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: TaskTemplates */ '@/views/Settings/TaskTemplates/TaskTemplates.vue')
            },
            {
                path: "security-permissions",
                name: "Security & Permissions",
                meta: {
                    title: "Security & Permissions",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Security & Permissions */ '@/views/Settings/SecurityPermissions/SecurityPermissions.vue')
            },
            {
                path: "routing-policy",
                name: "RoutingPolicy",
                meta: {
                    title: "Routing Policy",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Routing Policy */ '@/views/Settings/RoutingPolicy/RoutingPolicy.vue')
            },
            {
                path: "my-profile",
                name: "My Profile",
                meta: {
                    title: "My Profile",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: My Profile */ '@/views/Settings/MySettings/MySettings.vue')
            },
            {
                path: "change-password",
                name: "changePassword",
                meta: {
                    title: "Change Password",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Change Password */ '@/views/Settings/ChangePassword/ChangePassword.vue')
            },
            {
                path: "two-factor-auth",
                name: "twoFactorAuth",
                meta: {
                    title: "Two-Factor Authentication",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Two Factor Auth */ '@/views/Settings/TwoFactorAuth/TwoFactorAuth.vue')
            },
            {
                path: "integrations",
                name: "Integrations",
                meta: {
                    title: "Integrations",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Integrations */ '@/views/Settings/Integrations/Integrations.vue')
            },
            {
                path: "company",
                name: "Company",
                meta: {
                    title: "Company",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Company */ '@/views/Settings/Company/Company.vue')
            },
            {
                path: "notifications",
                name: "Notifications",
                meta: {
                    title: "Notifications",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Notifications */ '@/views/Settings/Notifications/Notifications.vue')
            },
            {
                path: "instance",
                name: "Instance",
                redirect: { name: "InstanceHealth" },
                meta: { title: "Instance", requiresAuth: true },
                component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceShell.vue'),
                children: [
                    { path: "health", name: "InstanceHealth", meta: { title: "Instance health", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceHealth.vue') },
                    { path: "settings", name: "InstanceSettings", meta: { title: "Instance settings", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceSettings.vue') },
                    { path: "enforcement", name: "InstanceEnforcement", meta: { title: "Enforcement", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceEnforcement.vue') },
                    { path: "egress", name: "InstanceEgress", meta: { title: "Egress", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceEgress.vue') },
                    { path: "instruction-patterns", name: "InstanceInstructionPatterns", meta: { title: "Instruction patterns", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceInstructionPatterns.vue') },
                    { path: "knowledge", name: "InstanceKnowledge", meta: { title: "Knowledge sources", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceKnowledge.vue') },
                    { path: "backups", name: "InstanceBackups", meta: { title: "Backups", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceBackups.vue') },
                    { path: "upgrade", name: "InstanceUpgrade", meta: { title: "Upgrade", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceUpgrade.vue') },
                    { path: "logs", name: "InstanceLogs", meta: { title: "Logs", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceLogs.vue') },
                    { path: "providers", name: "InstanceProviders", meta: { title: "AI providers", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceProviders.vue') },
                    { path: "stats", name: "InstanceStats", meta: { title: "Instance stats", requiresAuth: true }, component: () => import(/* webpackChunkName: "instance" */ '@/views/Settings/Instance/InstanceStats.vue') },
                ]
            },
            {
                path: "time-tracking",
                name: "Time Tracking",
                beforeEnter: timeTrackingGuard,
                meta: {
                    title: "Time Tracking",
                    requiresAuth: true
                },
                component: () => import(/* webpackChunkName: Time Tracking */ '@/views/Settings/TimeTracking/TimeTracking.vue')
            },
        ]
    },
]