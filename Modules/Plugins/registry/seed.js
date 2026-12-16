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
        latestVersion: '1.0.0',
        minAppVersion: '14.36.0',
        permissions: ['tasks:read'],
        entryPoints: { frontend: true, backend: true },
        projectToggle: false,
        featured: true,
        tags: ['pdf', 'merge', 'split', 'compress', 'convert', 'sign', 'watermark', 'encrypt', 'rotate', 'tools', 'documents'],
        sidebar: { icon: 'pdf_tools', label: 'Marketplace.plugin_pdf_tools' },
        settingsPanel: null,
        widgets: [],
        hooks: [],
        appUrl: '',
    },
];

module.exports = { SEED_PLUGINS };
