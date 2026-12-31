const { MongoClient } = require('mongodb');
const { resolveMongoUrl } = require('../../e2e/support/env');
const { listSprints, loginAs, readState, uniqueSuffix } = require('../../e2e/support/fixtures');

/* The task schema stamps createdAt itself, so only a real save shows that the day a task was made in ClickUp is kept. */

const state = readState();
const MADE = Date.UTC(2025, 2, 4, 9, 30);

jest.setTimeout(60000);

let client;
let tasks;
let owner;
let member;

beforeAll(async () => {
    client = await MongoClient.connect(resolveMongoUrl());
    tasks = client.db(String(state.companyId)).collection('tasks');
    owner = await loginAs('owner');
    member = await loginAs('member');
});

afterAll(async () => { if (client) await client.close(); });

const importInto = async (session, project, rows, options = {}) => {
    const [sprint] = await listSprints(owner.api, project._id);
    const res = await session.api.post('/api/v2/imports/clickup', { projectId: String(project._id), sprintId: String(sprint._id || sprint.id), rows, options });
    expect(res.body).toMatchObject({ status: true });
};

const rowsBy = (creator, suffix) => [
    { 'Task ID': `p-${suffix}`, 'Task Name': `[QA made] parent ${suffix}`, 'Date Created': String(MADE), Creator: creator },
    { 'Task ID': `c-${suffix}`, 'Task Name': `[QA made] child ${suffix}`, 'Parent ID': `p-${suffix}`, 'Date Created': String(MADE + 60000), Creator: creator },
];
const storedOf = async (suffix) => Promise.all(['parent', 'child'].map((kind) => tasks.findOne({ TaskName: `[QA made] ${kind} ${suffix}` })));

it('stores the day a task and its subtask were made, and the member who made them', async () => {
    const suffix = uniqueSuffix();
    await importInto(owner, state.projects.shared, rowsBy(state.users.member.email, suffix));
    const [parent, child] = await storedOf(suffix);
    expect(parent.createdAt).toEqual(new Date(MADE));
    expect(child.createdAt).toEqual(new Date(MADE + 60000));
    expect([parent, child].map((task) => String(task.Task_Leader))).toEqual([member.userId, member.userId]);
    expect(String(child.ParentTaskId)).toBe(String(parent._id));
    expect(parent.updatedAt.getTime()).toBeGreaterThan(MADE + 60000);
    expect(parent).not.toHaveProperty('importCreatedAt');
    expect(parent).not.toHaveProperty('creatorEmail');

    await importInto(owner, state.projects.shared, rowsBy(state.users.owner.email, suffix).map((row) => ({ ...row, 'Date Created': String(MADE - 9e8) })), { existing: 'update' });
    const [again] = await storedOf(suffix);
    expect(again.createdAt).toEqual(new Date(MADE));
    expect(String(again.Task_Leader)).toBe(member.userId);
});

it('names the importing person when a member imports, or when the creator cannot open the project', async () => {
    const [byMember, locked] = [uniqueSuffix(), uniqueSuffix()];
    await importInto(member, state.projects.shared, rowsBy(state.users.owner.email, byMember));
    await importInto(owner, state.projects.restricted, rowsBy(state.users.member.email, locked));
    expect(String((await storedOf(byMember))[0].Task_Leader)).toBe(member.userId);
    expect(String((await storedOf(locked))[0].Task_Leader)).toBe(owner.userId);
});
