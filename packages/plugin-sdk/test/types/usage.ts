import { AlianHubError, createApp, languageTag } from '@alianhub/plugin-sdk';
import type { App, AppMessage, Context, HostMessage, Manifest, Task } from '@alianhub/plugin-sdk';
import '@alianhub/plugin-sdk/global';
import { CHART_TYPES, VALID_PERMISSIONS, validateForStore, validateManifest } from '@alianhub/plugin-sdk/manifest';
import { verifyWebhook } from '@alianhub/plugin-sdk/server';
import type { ChartData, CounterData, WebhookEvent, WidgetDataRequest } from '@alianhub/plugin-sdk/server';

interface Note { text: string }

export async function page(): Promise<string> {
    const app: App = await createApp({ timeoutMs: 5000, autoResize: true, reportErrors: true });
    const context: Context = app.context;
    const tasks: Task[] = await app.getTasks({ filter: { AssigneeUserId: context.userId ?? '', statusType: ['default_active', 'active'] }, limit: 100 });
    const comments = await app.getComments({ filter: { taskId: tasks[0]._id } });
    const [person] = await app.getUsers({ filter: { userId: comments[0].userId } });
    const saved = await app.getData<Note>({ key: 'note', scope: 'user' });
    const { size } = await app.setData({ key: 'note', value: { text: saved?.value.text ?? '' } });
    const { deleted } = await app.deleteData({ key: 'note' });
    const keys = (await app.listData({ prefix: 'note' })).map(({ key }) => key);
    const config = await app.getConfig<{ showDone: boolean }>();

    const stop: () => void = app.onContextChange((now, before) => { if (now.theme !== before.theme) app.resize(0); });
    app.onDataChange(({ key }) => keys.push(key));
    stop();

    app.navigate(`/${context.companyId}/project/${tasks[0].ProjectID}`);
    app.reportError(new Error('No tasks'), { source: 'page', fatal: false });
    app.reportError('No tasks');

    // @ts-expect-error a comment list needs a task
    await app.getComments();
    // @ts-expect-error the context is read-only
    app.context.theme = 'dark';
    // @ts-expect-error there is no such permission
    const wrong: Manifest = { id: 'my-app', name: 'My app', version: '1.0.0', permissions: ['tasks:delete'] };

    return `${languageTag(context.locale)} ${person.name} ${size} ${deleted} ${config.showDone} ${wrong.id}`;
}

export function handle(error: unknown): string {
    if (error instanceof AlianHubError && error.code === 'permission_denied') return error.message;
    return AlianHub.languageTag('ptBr');
}

export const manifest: Manifest = {
    id: 'my-app',
    name: 'My app',
    version: '1.0.0',
    description: 'Shows the open tasks of the person who opens it.',
    pluginType: 'app',
    category: 'productivity',
    permissions: ['tasks:read', 'data:write'],
    appUrl: 'https://example.com/my-app/',
    sidebar: { label: 'My app', icon: 'target' },
    entryPoints: { taskPanel: { label: 'Notes', url: 'https://example.com/my-app/task.html' } },
    widgets: [
        { key: 'open', label: 'Open tasks', type: 'counter', dataUrl: 'https://example.com/my-app/open' },
        { key: 'week', label: 'This week', type: 'chart', chartType: 'line', dataUrl: 'https://example.com/my-app/week', size: { w: 6, h: 8 } },
        { key: 'board', label: 'Board', type: 'iframe', url: 'https://example.com/my-app/board.html' },
    ],
    hooks: { events: ['task.created'], webhookUrl: 'https://example.com/my-app/webhook' },
    settingsPanel: { label: 'Settings', fields: [{ key: 'showDone', type: 'boolean', label: 'Show done tasks', default: false }] },
};

export function receive(body: string, signature: string | undefined): string {
    if (!verifyWebhook({ secret: 'a-secret', body, signature })) return 'refused';
    const event = JSON.parse(body) as WebhookEvent;
    switch (event.event) {
        case 'plugin.test': return event.data.message;
        case 'task.status_changed': return `${event.previous?.statusType} → ${event.data.statusType}`;
        default: return event.entity?.id ?? '';
    }
}

export function answer(request: WidgetDataRequest): CounterData | ChartData {
    return request.widgetKey === 'open'
        ? { value: 12, unit: 'tasks', trend: -2 }
        : { chartType: CHART_TYPES[0], labels: ['Mon'], series: [{ name: 'Done', values: [3] }] };
}

export const problems: string[] = [...validateManifest(manifest).errors, ...validateForStore(manifest).warnings, ...VALID_PERMISSIONS];

export const sent: AppMessage = { type: 'alianhub:v1:error', payload: { message: 'It broke', fatal: true } };
export const got: HostMessage = { type: 'alianhub:v1:data-changed', payload: { key: 'note' } };
