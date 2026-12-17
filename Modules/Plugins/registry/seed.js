const SEED_PLUGINS = [
    {
        pluginId: 'alianhub-pdf-tools',
        name: 'PDF Tools',
        description: 'A complete PDF toolkit built into AlianHub. Merge, split, rotate, compress, watermark, sign, encrypt, convert and reorganise PDFs — all processing happens in your browser with zero file uploads, keeping your documents private.',
        author: 'Alian Software',
        authorUrl: 'https://alianhub.com',
        icon: 'pdf_tools',
        category: 'tools',
        pluginType: 'app',
        latestVersion: '1.1.0',
        minAppVersion: '14.36.0',
        permissions: ['tasks:read'],
        entryPoints: { frontend: true, backend: true },
        projectToggle: false,
        featured: true,
        tags: ['pdf', 'merge', 'split', 'compress', 'convert', 'sign', 'watermark', 'encrypt', 'rotate', 'tools', 'documents'],
        sidebar: { icon: 'pdf_tools', label: 'Marketplace.plugin_pdf_tools' },
        settingsPanel: {
            label: 'Marketplace.plugin_pdf_tools',
            fields: [
                { key: 'MCP_TOOLS_PDF', type: 'boolean', label: 'Marketplace.pdf_agent_access', help: 'Marketplace.pdf_agent_access_help', default: true },
            ],
        },
        changelog: [
            { version: '1.1.0', date: '2026-12-16', changes: 'A setting to choose whether AI agents may use PDF Tools in this workspace.' },
        ],
        widgets: [],
        hooks: [],
        appUrl: '',
    },
    {
        pluginId: 'alianhub-time-tracking',
        name: 'Time Tracking',
        description: 'Timers and manual time on tasks, weekly timesheets with approval, workload and tracker sheets, daily reminders and the desktop tracker. Turning it off hides all of it and stops agents logging time; time already logged is kept.',
        author: 'Alian Software',
        authorUrl: 'https://alianhub.com',
        icon: 'timer',
        category: 'productivity',
        pluginType: 'feature',
        latestVersion: '1.0.0',
        minAppVersion: '14.36.0',
        permissions: ['tasks:read'],
        entryPoints: { frontend: true, backend: true },
        projectToggle: false,
        featured: false,
        tags: ['time', 'timer', 'timesheet', 'approval', 'tracker', 'billable', 'hours'],
        settingsPanel: {
            label: 'Marketplace.plugin_time_tracking',
            fields: [
                { key: 'MCP_TOOLS_TIME', type: 'boolean', label: 'Marketplace.time_agent_access', help: 'Marketplace.time_agent_access_help', default: true },
            ],
        },
        changelog: [
            { version: '1.0.0', date: '2026-12-16', changes: 'Time tracking becomes a bundled plugin that an admin can turn off for the whole workspace.' },
        ],
        widgets: [],
        hooks: [],
        appUrl: '',
    },
];

SEED_PLUGINS.push(...require('./toolApps'));

module.exports = { SEED_PLUGINS };
