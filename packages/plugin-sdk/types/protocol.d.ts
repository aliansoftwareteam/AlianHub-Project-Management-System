import type { Permission } from './manifest.js';

/** AlianHub's own language codes. `languageTag()` turns one into a code `Intl` and `lang` understand. */
export type Locale = 'en' | 'ar' | 'ch' | 'fr' | 'ge' | 'gr' | 'gu' | 'hi' | 'it' | 'ja' | 'ko' | 'ptBr' | 'ru' | 'spa' | (string & {});

export type Theme = 'light' | 'dark';

export interface Context {
    readonly companyId: string;
    /** The project the person is looking at, or null. Always null in a dashboard widget. */
    readonly projectId: string | null;
    readonly userId: string | null;
    readonly locale: Locale;
    readonly theme: Theme;
    readonly pluginId: string;
    /** The permissions this installation holds. */
    readonly permissions: readonly Permission[];
    readonly appVersion: string;
    /** `taskPanel` in the tab on a task, missing everywhere else. */
    readonly entryPoint?: 'taskPanel';
    /** The open task. Task panel only. */
    readonly taskId?: string | null;
    /** The widget's `key` in the manifest. Dashboard widgets only. */
    readonly widgetKey?: string;
}

export type ErrorCode =
    | 'permission_denied'
    | 'invalid_request'
    | 'unknown_method'
    | 'not_active'
    | 'quota_exceeded'
    | 'failed'
    | 'timeout'
    | 'not_embedded'
    | (string & {});

export type DataScope = 'company' | 'user';

/** `default_active` is open, `active` is in progress, `close` is done. */
export type StatusType = 'default_active' | 'active' | 'close' | (string & {});

export interface Task {
    _id: string;
    TaskName: string;
    TaskKey: string;
    ProjectID: string;
    sprintId: string;
    status?: { text?: string; key?: number; value?: string; type?: StatusType };
    statusType: StatusType;
    AssigneeUserId: string[];
    DueDate?: string | null;
    Task_Priority?: string;
    createdAt: string;
    updatedAt: string;
}

export interface Project {
    _id: string;
    ProjectName: string;
    ProjectCode: string;
    isPrivateSpace: boolean;
    status?: unknown;
    StartDate?: string | null;
    DueDate?: string | null;
}

export interface User {
    userId: string;
    name: string | null;
    roleType: number;
}

export interface Comment {
    _id: string;
    /** Missing when the comment is only a file. */
    message?: string;
    taskId: string;
    projectId: string;
    userId: string;
    parentId?: string | null;
    createdAt: string;
}

export interface TaskFilter {
    _id?: string | string[];
    ProjectID?: string | string[];
    sprintId?: string | string[];
    AssigneeUserId?: string | string[];
    statusType?: StatusType | StatusType[];
}

export interface ListArgs<Filter> {
    filter?: Filter;
    /** 1 to 100. The default is 50. */
    limit?: number;
}

export interface DataEntry<Value = unknown> {
    key: string;
    scope: DataScope;
    value: Value;
    updatedAt: string;
}

export interface BridgeMethods {
    getTasks: { args: ListArgs<TaskFilter>; result: Task[] };
    getProjects: { args: ListArgs<{ _id?: string | string[] }>; result: Project[] };
    getUsers: { args: ListArgs<{ userId?: string | string[] }>; result: User[] };
    getComments: { args: ListArgs<{ taskId: string }> & { filter: { taskId: string } }; result: Comment[] };
    getConfig: { args: Record<string, never>; result: Record<string, unknown> };
    getData: { args: { key: string; scope?: DataScope }; result: DataEntry | null };
    setData: { args: { key: string; value: unknown; scope?: DataScope }; result: { key: string; scope: DataScope; size: number; updatedAt: string } };
    deleteData: { args: { key: string; scope?: DataScope }; result: { key: string; scope: DataScope; deleted: boolean } };
    listData: { args: { scope?: DataScope; prefix?: string }; result: Array<{ key: string; size: number; updatedAt: string }> };
}

export type ApiRequest = {
    [Method in keyof BridgeMethods]: { requestId: string | number; method: Method; args?: BridgeMethods[Method]['args'] };
}[keyof BridgeMethods];

export type ApiResponse =
    | { requestId: string | number; result: unknown }
    | { requestId: string | number; error: { code: ErrorCode; message: string } };

export type ContextChange = Pick<Context, 'projectId' | 'locale' | 'theme' | 'taskId'>;

export interface ErrorReport {
    /** AlianHub keeps the first 300 characters. Leave personal data out. */
    message: string;
    source?: string;
    /** Missing or true: AlianHub replaces the app with a "stopped working" screen. */
    fatal?: boolean;
}

/** What AlianHub posts to an app. */
export type HostMessage =
    | { type: 'alianhub:v1:init'; payload: Context }
    | { type: 'alianhub:v1:context-changed'; payload: ContextChange }
    | { type: 'alianhub:v1:data-changed'; payload: { key: string } }
    | { type: 'alianhub:v1:api-response'; payload: ApiResponse };

/** What an app posts to AlianHub. */
export type AppMessage =
    | { type: 'alianhub:v1:api'; payload: ApiRequest }
    | { type: 'alianhub:v1:navigate'; payload: { path: string } }
    | { type: 'alianhub:v1:resize'; payload: { height: number } }
    | { type: 'alianhub:v1:error'; payload: ErrorReport };
