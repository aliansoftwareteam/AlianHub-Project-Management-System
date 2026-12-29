const CLIENT = { 'public/alianhub.js': 'alianhub.js', 'public/theme.css': 'theme.css' };
const VERSION = '0.1.0';

const common = ({ id, name }, description) => ({ id, name, version: VERSION, description });
const changelog = [{ version: VERSION, changes: 'First version.' }];

/* `shared` maps a file of the app to one in templates/shared; everything in templates/<name> is copied as it is. */
export const TEMPLATES = {
    app: {
        about: 'A page that lists the open tasks of the person who opens it',
        shared: CLIENT,
        manifest: ({ url, ...app }) => ({
            ...common(app, 'Lists the open tasks of the person who opens it, the ones due first at the top.'),
            pluginType: 'app',
            category: 'productivity',
            permissions: ['tasks:read', 'projects:read'],
            appUrl: url,
            sidebar: { label: app.name, icon: 'inbox' },
            changelog,
        }),
        dev: ({ url }) => ({ map: { [url]: './public/' } }),
    },
    'task-panel': {
        about: 'A tab on every task, with notes that are kept in AlianHub',
        shared: CLIENT,
        manifest: ({ url, ...app }) => ({
            ...common(app, 'Adds a tab to every task where each person can keep a note for the others.'),
            pluginType: 'feature',
            category: 'productivity',
            permissions: ['data:read', 'data:write', 'users:read'],
            entryPoints: { taskPanel: { label: 'Notes', url, icon: 'edit' } },
            changelog,
        }),
        dev: ({ url }) => ({ map: { [url]: './public/' } }),
    },
    webhook: {
        about: 'A small server that hears about new and changed tasks',
        shared: { 'verifyWebhook.js': 'verifyWebhook.js' },
        scripts: { start: 'node server.js' },
        manifest: ({ url, ...app }) => ({
            ...common(app, 'Tells a server of your own when a task is made or its status changes.'),
            pluginType: 'feature',
            category: 'integrations',
            permissions: ['tasks:read'],
            hooks: { events: ['task.created', 'task.status_changed'], webhookUrl: `${url}webhook` },
            changelog,
        }),
        dev: ({ url }) => ({ map: { [url]: 'http://localhost:8787/' }, server: 'server.js' }),
    },
};
