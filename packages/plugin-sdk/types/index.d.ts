import type { BridgeMethods, Context, DataEntry, ErrorCode, Locale } from './protocol.js';

export * from './protocol.js';
export type * from './manifest.js';

export declare class AlianHubError extends Error {
    constructor(code: ErrorCode, message: string);
    readonly name: 'AlianHubError';
    readonly code: ErrorCode;
}

export interface CreateAppOptions {
    /** How long to wait for the context and for each answer. The default is 15000. */
    timeoutMs?: number;
    /** Keep the frame as tall as the page. */
    autoResize?: boolean;
    /** Report uncaught errors and rejected promises to AlianHub. The app stays on screen. */
    reportErrors?: boolean;
    /** Only for tests: a window to use instead of the real one. */
    window?: unknown;
}

export interface ReportOptions {
    /** True replaces the app with AlianHub's "stopped working" screen. The default is false. */
    fatal?: boolean;
    /** Where it happened, such as a function or a file. */
    source?: string;
}

type Args<Method extends keyof BridgeMethods> = BridgeMethods[Method]['args'];
type Result<Method extends keyof BridgeMethods> = Promise<BridgeMethods[Method]['result']>;

export interface App {
    /** Always the current context. */
    readonly context: Context;
    /** Called when the project, language, theme or task changes. Returns a function that stops it. */
    onContextChange(listener: (context: Context, previous: Context) => void): () => void;
    /** Called when someone changes a key in the company's app data. Returns a function that stops it. */
    onDataChange(listener: (change: { key: string }) => void): () => void;

    getTasks(args?: Args<'getTasks'>): Result<'getTasks'>;
    getProjects(args?: Args<'getProjects'>): Result<'getProjects'>;
    getUsers(args?: Args<'getUsers'>): Result<'getUsers'>;
    getComments(args: Args<'getComments'>): Result<'getComments'>;
    getConfig<Config = Record<string, unknown>>(): Promise<Config>;
    getData<Value = unknown>(args: Args<'getData'>): Promise<DataEntry<Value> | null>;
    setData(args: Args<'setData'>): Result<'setData'>;
    deleteData(args: Args<'deleteData'>): Result<'deleteData'>;
    listData(args?: Args<'listData'>): Result<'listData'>;

    /** Opens a page of this workspace, such as `/<companyId>/project/<projectId>`. */
    navigate(path: string): void;
    /** Sets the height of the frame in pixels. 0 fills the page again. */
    resize(height: number): void;
    reportError(error: unknown, options?: ReportOptions): void;
}

/** Waits for AlianHub's context. Call it once and share the result. */
export declare function createApp(options?: CreateAppOptions): Promise<App>;

/** `ptBr` → `pt-BR`, `ge` → `de` and so on. */
export declare function languageTag(locale?: Locale): string;
