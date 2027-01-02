const { createApiClient } = require('../../e2e/support/api');
const { createProject, createTask, loginAs, readState, uniqueSuffix } = require('../../e2e/support/fixtures');

const state = readState();
const TASKS = 7;

jest.setTimeout(120000);

let api;
let projectId;
let made;

const page = (query) => api.get('/api/public-v1/tasks', { query: { projectId, ...query } });
const idsOf = (res) => res.body.data.map((task) => String(task._id));

beforeAll(async () => {
    const owner = await loginAs('owner');
    const project = await createProject(owner.api, { name: `[QA paging] ${uniqueSuffix()}`, assigneeIds: [owner.userId], createdBy: owner.userId });
    projectId = String(project._id);
    made = [];
    for (let i = 0; i < TASKS; i += 1) {
        made.push(String((await createTask(owner.api, { project, name: `Page me ${i}`, user: state.users.owner, companyOwnerId: owner.userId }))._id));
    }
    const token = await owner.api.post('/api/v2/api-tokens', { name: `[QA paging] ${uniqueSuffix()}`, scopes: ['read'] });
    expect(token.body.status).toBe(true);
    api = createApiClient({ baseURL: state.baseURL, accessToken: token.body.data.token, companyId: state.companyId });
});

it('reaches every task of a project once, page by page', async () => {
    const seen = [];
    let cursor = '';
    let pages = 0;
    do {
        const res = await page({ limit: 3, cursor });
        expect(res.status).toBe(200);
        expect(res.body.hasMore).toBe(res.body.nextCursor !== null);
        seen.push(...idsOf(res));
        cursor = res.body.nextCursor;
        pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toHaveLength(TASKS);
    expect(new Set(seen)).toEqual(new Set(made));
});

it('answers a caller that sends no cursor as before, and says there is more', async () => {
    const res = await page({ limit: 3 });
    expect(res.body.data).toHaveLength(3);
    expect(res.body.hasMore).toBe(true);
    expect(res.body).not.toHaveProperty('nextCursor');
});

it('refuses a cursor that is no task id', async () => {
    expect((await page({ cursor: 'abc' })).status).toBe(400);
});
