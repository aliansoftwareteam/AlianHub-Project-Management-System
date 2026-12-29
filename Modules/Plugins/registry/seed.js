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
        releasedAt: '2026-12-10',
        screenshots: [
            { url: '/marketplace/screenshots/alianhub-pdf-tools-1.jpg', caption: 'Sixteen PDF tools on one page' },
            { url: '/marketplace/screenshots/alianhub-pdf-tools-2.jpg', caption: 'Merge PDFs in the order you choose' },
        ],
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
];

SEED_PLUGINS.push(...require('./toolApps'));

module.exports = { SEED_PLUGINS };
