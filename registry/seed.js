const SEED_PLUGINS = [
    {
        pluginId: 'alianhub-pdf-tools',
        name: 'PDF Tools',
        description: 'Merge, split, compress, convert and secure PDFs — all inside AlianHub, no uploads needed.',
        author: 'AlianHub',
        icon: 'file_pdf',
        category: 'tools',
        pluginType: 'app',
        latestVersion: '1.0.0',
        minAppVersion: '14.36.0',
        installCount: 0,
        permissions: ['tasks:read'],
        entryPoints: { frontend: true, backend: true },
        projectToggle: false,
        featured: true,
        tags: ['pdf', 'merge', 'split', 'compress', 'convert', 'tools', 'documents'],
        sidebar: { icon: 'file_pdf', label: 'Marketplace.plugin_pdf_tools' },
        appUrl: '',
    },
];

module.exports = { SEED_PLUGINS };
