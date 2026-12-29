export type Permission =
    | 'tasks:read' | 'tasks:write'
    | 'projects:read' | 'projects:write'
    | 'users:read'
    | 'comments:read' | 'comments:write'
    | 'time:read' | 'time:write'
    | 'custom-fields:read' | 'custom-fields:write'
    | 'settings:read'
    | 'data:read' | 'data:write';

export type Category =
    | 'productivity' | 'reporting' | 'integrations' | 'communication' | 'design'
    | 'development' | 'analytics' | 'automation' | 'tools' | 'other';

export type HookEvent =
    | 'task.created' | 'task.status_changed' | 'task.assignee_changed'
    | 'task.priority_changed' | 'task.due_date_changed' | 'task.updated'
    | 'project.created' | 'project.updated' | 'project.archived'
    | 'comment.created' | 'comment.updated'
    | 'page.created' | 'page.updated';

export type PluginType = 'feature' | 'app';
export type FieldType = 'text' | 'number' | 'boolean' | 'select' | 'multiselect' | 'color';
export type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'donut';

type Option = string | number | { value: string | number; label?: string };

interface Field<Type extends FieldType, Value> {
    /** Starts with a letter; letters, digits and _ only; at most 64 characters. */
    key: string;
    type: Type;
    label: string;
    help?: string;
    required?: boolean;
    default?: Value;
}

export type SettingsField =
    | (Field<'text', string> & { pattern?: string })
    | (Field<'number', number> & { min?: number; max?: number })
    | Field<'boolean', boolean>
    | (Field<'select', string | number> & { options: Option[] })
    | (Field<'multiselect', Array<string | number>> & { options: Option[] })
    | Field<'color', string>;

interface WidgetBase {
    /** Lowercase letters, digits, - and _; at most 40 characters. */
    key: string;
    label: string;
    description?: string;
    /** In dashboard cells: 3 to 12 wide, 4 to 22 high. The default is 4 by 8. */
    size?: { w: number; h: number };
}

export type Widget =
    | (WidgetBase & { type: 'iframe'; url: string })
    | (WidgetBase & { type: 'counter'; dataUrl: string })
    | (WidgetBase & { type: 'chart'; dataUrl: string; chartType?: ChartType });

export interface Manifest {
    /** Lowercase letters, digits and hyphens. */
    id: string;
    name: string;
    version: string;
    description?: string;
    author?: string;
    authorUrl?: string;
    icon?: string;
    category?: Category;
    tags?: string[];
    pluginType?: PluginType;
    minAppVersion?: string;
    permissions?: Permission[];
    /** Lets an admin turn the app off in single projects. */
    projectToggle?: boolean;
    appUrl?: string;
    sidebar?: { label: string; icon?: string };
    entryPoints?: { taskPanel?: { label: string; url?: string; icon?: string } };
    widgets?: Widget[];
    hooks?: HookEvent[] | { events: HookEvent[]; webhookUrl?: string };
    settingsPanel?: { label: string; fields?: SettingsField[] };
    screenshots?: Array<{ url: string; caption?: string }>;
    changelog?: Array<{ version: string; changes: string; date?: string }>;
    /** YYYY-MM-DD. */
    releasedAt?: string;
}

export interface ManifestCheck {
    valid: boolean;
    errors: string[];
}

export declare const VALID_PERMISSIONS: readonly Permission[];
export declare const VALID_CATEGORIES: readonly Category[];
export declare const VALID_PLUGIN_TYPES: readonly PluginType[];
export declare const VALID_HOOK_EVENTS: readonly HookEvent[];
export declare const FIELD_TYPES: readonly FieldType[];
export declare const WIDGET_TYPES: readonly Widget['type'][];
export declare const CHART_TYPES: readonly ChartType[];

/** The rules every AlianHub server applies. */
export declare function validateManifest(manifest: unknown): ManifestCheck;

/** The same rules plus the ones the marketplace adds. */
export declare function validateForStore(manifest: unknown): ManifestCheck & { warnings: string[] };

/** Every address the manifest names, with the field it is in. */
export declare function addressesOf(manifest: unknown): Array<{ field: string; url: string }>;

export declare function isCompatible(minAppVersion: string | undefined, currentVersion: string): boolean;
export declare function isAppUrl(value: unknown): boolean;
export declare function isScreenshotUrl(value: unknown): boolean;
export declare function hookSpecOf(manifest: unknown): { events: HookEvent[]; webhookUrl: string };
