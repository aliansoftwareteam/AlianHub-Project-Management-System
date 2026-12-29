process.env.AUTOMATION_QUEUE_DRIVER = 'inline';
const mockDb = require('./fixtures/fakeMongo').create();
const mockAccess = { allowed: true };

jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...a) => mockDb.crud(...a) }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../Modules/Audit/recorder', () => ({ recordAudit: jest.fn() }));
jest.mock('../Config/permissionGuard', () => ({
    ...jest.requireActual('../Config/permissionGuard'),
    evaluatePermission: jest.fn(async () => (mockAccess.allowed ? true : 0)),
}));

const { SCHEMA_TYPE } = require('../Config/schemaType');
const { schema } = require('../utils/mongo-handler/schema');
const domainEventBus = require('../event/domainEventBus');
const socketEmitter = require('../event/socketEventEmitter');
const registry = require('../Modules/Automations/engine/registry');
const matcher = require('../Modules/Automations/engine/matcher');
const epics = require('../Modules/Automations/engine/epicTrigger');
const setEpicStatus = require('../Modules/Automations/engine/actions/setEpicStatus');
const { TEMPLATES } = require('../Modules/Automations/templates');

const C = '6f0000000000000000000c01';
const PROJECT = '6f0000000000000000000a01';
const EPIC = '6f0000000000000000000e01';
const USER = '6f0000000000000000000011';
const RULE = '6f0000000000000000000f01';
const EVENT = 'task.epic_tasks_all_done';

let events;
const record = (envelope) => { events.push(envelope); };
const allDone = () => events.filter((e) => e.type === EVENT);

const seedEpic = (over = {}) => mockDb.seed(SCHEMA_TYPE.EPICS, { _id: EPIC, name: 'Checkout', ProjectID: PROJECT, status: 'in_progress', deletedStatusKey: 0, ...over });
let keyCount = 0;
const seedTask = (over = {}) => {
    keyCount += 1;
    return mockDb.seed(SCHEMA_TYPE.TASKS, {
        _id: `6f00000000000000000${String(1000 + keyCount).padStart(5, '0')}`, TaskName: `Task ${keyCount}`, CompanyId: C, ProjectID: PROJECT,
        sprintId: 'sp1', isParentTask: true, statusType: 'active', deletedStatusKey: 0, epicId: EPIC, AssigneeUserId: [], ...over,
    });
};

const stored = (task) => mockDb.store[SCHEMA_TYPE.TASKS].find((t) => String(t._id) === String(task._id));
const epicNow = () => mockDb.store[SCHEMA_TYPE.EPICS].find((e) => String(e._id) === EPIC);

/* Changes the stored task and answers the envelope the bus would publish for it. */
const change = (task, patch, changed) => {
    const previous = domainEventBus.trimTask(stored(task));
    Object.assign(stored(task), patch);
    return domainEventBus.buildEnvelope({
        companyId: C, type: 'task.updated', doc: stored(task), changedFields: new Set(changed), previous, actor: { kind: 'user', userId: USER }, depth: 0,
    });
};
const close = (task) => epics.onEnvelope(change(task, { statusType: 'close' }, ['statusType', 'status', 'statusKey']));
const reopen = (task) => epics.onEnvelope(change(task, { statusType: 'active' }, ['statusType', 'status', 'statusKey']));
const leave = (task) => epics.onEnvelope(change(task, { epicId: null }, ['epicId']));
const remove = (task) => epics.onEnvelope(change(task, { deletedStatusKey: 1 }, ['deletedStatusKey']));

beforeEach(() => {
    Object.keys(mockDb.store).forEach((k) => { mockDb.store[k].length = 0; });
    mockDb.calls.length = 0;
    matcher.invalidateAll();
    mockAccess.allowed = true;
    events = [];
    domainEventBus.bus.on('domain.event', record);
});

afterEach(() => {
    domainEventBus.bus.removeListener('domain.event', record);
    jest.restoreAllMocks();
});

describe('the epic trigger is registered', () => {
    it('is a task trigger with no before and after, and keeps its state in a declared epic field', () => {
        expect(registry.getTrigger(EVENT)).toMatchObject({ entity: 'task', hasDiff: false });
        expect(schema.epics.tasksAllDone).toBeDefined();
    });

    it('an envelope names the epic of a task and whether it is deleted', () => {
        expect(domainEventBus.trimTask({ _id: 'a1', epicId: EPIC, deletedStatusKey: 1 })).toMatchObject({ epicId: EPIC, deletedStatusKey: 1 });
    });
});

describe('when the last open task of an epic closes', () => {
    it('publishes one event, on that task', async () => {
        seedEpic();
        const done = seedTask({ statusType: 'close' });
        const last = seedTask();
        await close(last);
        expect(allDone()).toHaveLength(1);
        expect(allDone()[0].entity.id).toBe(String(last._id));
        expect(epicNow().tasksAllDone).toBe(true);
        expect(String(done._id)).not.toBe(String(last._id));
    });

    it('does not publish while another task is open', async () => {
        seedEpic();
        seedTask();
        await close(seedTask());
        expect(allDone()).toHaveLength(0);
    });

    it('two tasks closed together publish once', async () => {
        seedEpic();
        const a = seedTask();
        const b = seedTask();
        const first = change(a, { statusType: 'close' }, ['statusType']);
        const second = change(b, { statusType: 'close' }, ['statusType']);
        await Promise.all([epics.onEnvelope(first), epics.onEnvelope(second)]);
        expect(allDone()).toHaveLength(1);
    });

    it('publishes again after a task is reopened and closed', async () => {
        seedEpic();
        const task = seedTask();
        await close(task);
        await reopen(task);
        expect(epicNow().tasksAllDone).toBe(false);
        await close(task);
        expect(allDone()).toHaveLength(2);
    });

    it('does nothing for an archived epic', async () => {
        seedEpic({ deletedStatusKey: 2 });
        await close(seedTask());
        expect(allDone()).toHaveLength(0);
    });
});

describe('when the last open task leaves the epic or is deleted', () => {
    it('publishes on a task still in the epic when the open one leaves', async () => {
        seedEpic();
        const kept = seedTask({ statusType: 'close' });
        await leave(seedTask());
        expect(allDone()).toHaveLength(1);
        expect(allDone()[0].entity.id).toBe(String(kept._id));
    });

    it('publishes on a task still in the epic when the open one is deleted', async () => {
        seedEpic();
        const kept = seedTask({ statusType: 'close' });
        await remove(seedTask());
        expect(allDone()[0].entity.id).toBe(String(kept._id));
    });

    it('does not publish for an epic left with no tasks', async () => {
        seedEpic();
        await leave(seedTask());
        expect(allDone()).toHaveLength(0);
    });
});

describe('set_epic_status', () => {
    const run = (task, status = 'done') => setEpicStatus.run({ companyId: C, entity: { id: String(task._id) }, config: { status }, context: { ruleId: RULE, actingUserId: USER } });

    it('changes the epic of the task and tells the epic\'s project', async () => {
        const emit = jest.spyOn(socketEmitter, 'emit');
        seedEpic();
        const result = await run(seedTask());
        expect(result).toMatchObject({ changed: true, epicId: EPIC, status: 'done' });
        expect(epicNow().status).toBe('done');
        expect(emit).toHaveBeenCalledWith('update', expect.objectContaining({ module: 'epics' }));
    });

    it('skips a task with no epic', async () => {
        seedEpic();
        expect(await run(seedTask({ epicId: null }))).toEqual({ changed: false, skipped: 'the task has no epic' });
        expect(epicNow().status).toBe('in_progress');
    });

    it('is refused on an archived epic', async () => {
        seedEpic({ deletedStatusKey: 2 });
        await expect(run(seedTask())).rejects.toThrow('archived');
    });

    it('is refused when the rule\'s owner may not create tasks in the project', async () => {
        mockAccess.allowed = false;
        seedEpic();
        await expect(run(seedTask())).rejects.toThrow('may not change its epics');
        expect(epicNow().status).toBe('in_progress');
    });

    it('takes only an epic status', async () => {
        seedEpic();
        await expect(run(seedTask(), 'closed')).rejects.toThrow('status must be one of');
    });
});

describe('the epic status condition', () => {
    it('reads the status of the task\'s epic for a rule that asks for it', async () => {
        seedEpic({ status: 'done' });
        const task = seedTask({ statusType: 'close' });
        mockDb.seed(SCHEMA_TYPE.AUTOMATION_RULES, {
            _id: RULE, name: 'Reopen', enabled: true, deletedStatusKey: 0, version: 2, scope: { allProjects: true },
            trigger: { type: 'event', event: 'task.status_changed' },
            conditions: { op: 'eq', field: 'epicStatus', value: 'done' }, steps: [],
        });
        const envelope = change(task, { statusType: 'active' }, ['statusType']);
        const matched = await matcher.match(C, { ...envelope, type: 'task.status_changed' });
        expect(matched.map((rule) => String(rule._id))).toEqual([RULE]);
    });
});

describe('the epic status in a condition step', () => {
    const runner = require('../Modules/Automations/engine/runner');
    const step = (value) => ({ id: 's1', type: 'condition', condition: { op: 'eq', field: 'epicStatus', value } });
    it('reads the status of the task\'s epic, as a rule condition does', async () => {
        seedEpic({ status: 'done' });
        const envelope = change(seedTask(), { statusType: 'active' }, ['statusType']);
        const at = (value) => runner.executeStep(step(value), { companyId: C, envelope, outputs: {}, context: {} });
        expect((await at('done')).output.passed).toBe(true);
        expect((await at('open')).output.passed).toBe(false);
    });
});

describe('the epic templates', () => {
    it('are two recipes in the epics category', () => {
        expect(TEMPLATES.filter((t) => t.category === 'epics').map((t) => t.id)).toEqual(['epic_all_done_close', 'epic_task_reopened']);
    });
});

describe('the epic status in a sentence', () => {
    const S = require('../Modules/Automations/helpers/sentenceRules');
    it('is written in words and read back to the stored value, in either spelling', () => {
        const rule = { trigger: { type: 'event', event: 'task.updated' }, conditions: { op: 'eq', field: 'epicStatus', value: 'in_progress' }, steps: [{ id: 's1', type: 'action', action: 'set_epic_status', config: { status: 'in_progress' } }] };
        const sentence = S.describeRule(rule);
        expect(sentence).toContain('its epic is in progress');
        expect(sentence).toContain("set the epic's status to in progress");
        expect(sentence).not.toContain('in_progress');
        for (const words of [sentence, sentence.replace(/in progress/g, 'in_progress')]) {
            const { rule: read } = S.parseSentence(words);
            expect(read.conditions).toEqual({ op: 'eq', field: 'epicStatus', value: 'in_progress' });
            expect(read.steps[0].config).toEqual({ status: 'in_progress' });
        }
    });

    it('says which status the task left, for the reopen template, and reads it back', () => {
        const left = { op: 'changedFrom', field: 'statusRef', value: ['p1:3'], label: 'Shipped' };
        const rule = {
            trigger: { type: 'event', event: 'task.status_changed' },
            conditions: { op: 'and', args: [left, { op: 'eq', field: 'epicStatus', value: 'done' }] },
            steps: [{ id: 's1', type: 'action', action: 'set_epic_status', config: { status: 'in_progress' } }],
        };
        const sentence = S.describeRule(rule);
        expect(sentence).toContain('if the status was Shipped and its epic is done');

        const statuses = [{ projectId: 'p1', key: 3, name: 'Shipped', type: 'close' }];
        const { rule: read, errors } = S.parseSentence(sentence, { statuses });
        expect(errors).toEqual([]);
        expect(read.conditions.args[0]).toMatchObject({ op: 'changedFrom', field: 'statusRef', value: ['p1:3'], label: 'Shipped' });
    });

    it('names the status type when the rule was filled with no project to read', () => {
        const rule = { trigger: { type: 'event', event: 'task.status_changed' }, conditions: { op: 'changedFrom', field: 'statusType', value: 'close' }, steps: [] };
        expect(S.describeRule(rule)).toContain('if the status was done');
    });
});
