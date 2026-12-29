export const FULL_MANIFEST = Object.freeze({
    id: 'my-app',
    name: 'My app',
    version: '1.2.0',
    description: 'Shows the open tasks of the person who opens it.',
    pluginType: 'app',
    category: 'productivity',
    author: 'Example Ltd',
    authorUrl: 'https://my-app.dev',
    permissions: ['tasks:read', 'data:read', 'data:write'],
    appUrl: 'https://my-app.dev/app/',
    sidebar: { label: 'My app', icon: 'target' },
    entryPoints: { taskPanel: { label: 'Notes', url: 'https://my-app.dev/app/task.html' } },
    widgets: [
        { key: 'open', label: 'Open tasks', type: 'counter', dataUrl: 'https://api.my-app.dev/open' },
        { key: 'board', label: 'Board', type: 'iframe', url: 'https://my-app.dev/app/board.html' },
    ],
    hooks: { events: ['task.created', 'task.status_changed'], webhookUrl: 'https://api.my-app.dev/webhook' },
    settingsPanel: { label: 'Settings', fields: [{ key: 'showDone', type: 'boolean', label: 'Show done tasks', default: false }] },
    screenshots: [{ url: 'https://my-app.dev/shot.png', caption: 'The list' }],
    changelog: [{ version: '1.2.0', changes: 'Widgets.' }, { version: '1.0.0', changes: 'First version.' }],
});

/** A pattern that would run for hours on its own default. */
export const SLOW_SETTING = Object.freeze({ key: 'code', type: 'text', label: 'Code', pattern: '(a+)+b', default: 'a'.repeat(40) });

export const without = (manifest, ...fields) => Object.fromEntries(Object.entries(manifest).filter(([field]) => !fields.includes(field)));
