import { settingsFieldsOf } from '../../../rules/settingsFields.cjs';
import { METHOD_PERMISSIONS } from '../host/bridge.js';
import { invalid, refusal } from './errors.js';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_VALUES = 100;
const MAX_TEXT = 200;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const KINDS = {
    id(value) {
        if (typeof value !== 'string' || !OBJECT_ID.test(value)) throw invalid('An id filter takes a 24-character id.');
        return value.toLowerCase();
    },
    text(value) {
        if (typeof value !== 'string' || value.length > MAX_TEXT) throw invalid(`A text filter takes a string of at most ${MAX_TEXT} characters.`);
        return value;
    },
};

function matcherOf(filter, allowed) {
    if (filter === undefined || filter === null) return () => true;
    if (!isObject(filter)) throw invalid('filter must be an object.');
    const tests = Object.entries(filter).map(([field, wanted]) => {
        const kind = Object.hasOwn(allowed, field) && KINDS[allowed[field]];
        if (!kind) throw invalid(`Filtering on "${field}" is not supported.`);
        if (Array.isArray(wanted) && wanted.length > MAX_VALUES) throw invalid(`A filter takes at most ${MAX_VALUES} values.`);
        const values = [wanted].flat().map((value) => kind(value));
        return (row) => [row[field]].flat().some((value) => values.includes(value));
    });
    return (row) => tests.every((test) => test(row));
}

function limitOf({ limit }) {
    if (limit === undefined) return DEFAULT_LIMIT;
    const wanted = Number(limit);
    if (!Number.isInteger(wanted) || wanted < 1) throw invalid('limit must be a positive whole number.');
    return Math.min(wanted, MAX_LIMIT);
}

const configOf = (manifest, saved) => ({
    ...Object.fromEntries(settingsFieldsOf(manifest).filter((field) => field?.default !== undefined).map((field) => [field.key, field.default])),
    ...saved,
});

/** Answers a bridge call as AlianHub's server does, for the manifest and the saved settings of that moment. */
export function createMockApi({ workspace, appData, current }) {
    const list = (rows, allowed) => (args) => rows.filter(matcherOf(args.filter, allowed)).slice(0, limitOf(args));

    const methods = {
        getTasks: list(workspace.tasks, { _id: 'id', ProjectID: 'id', sprintId: 'id', AssigneeUserId: 'text', statusType: 'text' }),
        getProjects: list(workspace.projects, { _id: 'id' }),
        getUsers: list(workspace.people, { userId: 'text' }),
        getComments(args) {
            if (!isObject(args.filter) || typeof args.filter.taskId !== 'string' || !OBJECT_ID.test(args.filter.taskId)) throw invalid('getComments needs filter.taskId.');
            return list(workspace.comments, { taskId: 'id' })(args);
        },
        getConfig: () => configOf(current().manifest, current().config),
        ...appData,
    };

    return function call(method, args) {
        if (typeof method !== 'string' || !Object.hasOwn(METHOD_PERMISSIONS, method)) throw refusal('unknown_method', `Unknown method "${method}".`);
        if (args !== undefined && !isObject(args)) throw invalid('args must be an object.');
        const { manifest } = current();
        const needs = METHOD_PERMISSIONS[method];
        if (needs && !(manifest.permissions || []).includes(needs)) throw refusal('permission_denied', `Plugin "${manifest.id}" lacks permission: ${needs}`);
        return methods[method](args || {});
    };
}
