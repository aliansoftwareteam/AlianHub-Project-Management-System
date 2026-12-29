import type { ChartType, HookEvent } from './manifest.js';
import type { StatusType } from './protocol.js';

export interface Actor {
    userId: string | null;
    kind: 'user' | 'automation' | 'agent' | 'system' | 'import';
}

export interface TaskEventData {
    _id: string;
    TaskKey: string | null;
    TaskName: string | null;
    statusType: StatusType | null;
    statusKey: number | null;
    Task_Priority: string | null;
    AssigneeUserId: string[];
    Task_Leader: string | null;
    DueDate: string | null;
    startDate: string | null;
    taskType: string | null;
    isParentTask: boolean;
    ParentTaskId: string | null;
    ProjectID: string | null;
    sprintId: string | null;
    epicId: string | null;
    /** 0 is in use, 1 is deleted, 2 is archived. */
    deletedStatusKey: number | null;
}

export interface CommentEventData {
    _id: string;
    projectId: string | null;
    sprintId: string | null;
    taskId: string | null;
    isDeleted: boolean;
}

export interface PageEventData {
    _id: string;
    ids: string[];
    ProjectID: string | null;
    visibility: string | null;
    createdByAgent: boolean;
    deletedStatusKey: number;
}

export interface Delivery<Event extends string, Data> {
    /** The same on every retry, so it tells a repeat from a new event. */
    deliveryId: string;
    event: Event;
    occurredAt: string;
    pluginId: string;
    companyId: string;
    actor: Actor | null;
    entity: { kind: string; id: string; key?: string | null } | null;
    scope: { projectId: string | null; sprintId: string | null } | null;
    data: Data;
    /** The task fields that changed. Empty for a comment, a page and a test. */
    changedFields: string[];
    /** The same task as this server last saw it, or null. */
    previous: Data | null;
}

export type TaskEvent = Delivery<Extract<HookEvent, `task.${string}`>, TaskEventData>;
export type CommentEvent = Delivery<Extract<HookEvent, `comment.${string}`>, CommentEventData>;
export type PageEvent = Delivery<Extract<HookEvent, `page.${string}`>, PageEventData>;
export type TestEvent = Delivery<'plugin.test', { message: string }>;

/** The JSON body of a webhook delivery. */
export type WebhookEvent = TaskEvent | CommentEvent | PageEvent | TestEvent;

/** The JSON body AlianHub posts to a widget's `dataUrl`. */
export interface WidgetDataRequest {
    event: 'widget.data';
    pluginId: string;
    companyId: string;
    widgetKey: string;
    requestedAt: string;
}

export interface CounterData {
    value: number;
    label?: string;
    unit?: string;
    trend?: number;
}

export interface ChartData {
    chartType?: ChartType;
    /** 1 to 50. */
    labels: string[];
    /** 1 to 5, each with one number per label. A pie or donut takes one. */
    series: Array<{ name?: string; values: number[] }>;
}
