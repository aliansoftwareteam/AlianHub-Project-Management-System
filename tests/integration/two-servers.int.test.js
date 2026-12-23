const crypto = require('node:crypto');
const path = require('node:path');
const { io } = require('socket.io-client');
const { STATE_DIR, resolveMongoUrl } = require('../../e2e/support/env');
const { createProject, createTask, inviteMember, login, loginAs, readState, uniqueSuffix } = require('../../e2e/support/fixtures');
const { startServer } = require('../../e2e/support/server');
const { createFakeRedis } = require('../support/fakeRedis');

/* Two real servers on one database and one Redis, as behind a load balancer. TEST_REDIS_URL names a real Redis. */

const BOOT_TIMEOUT_MS = 240000;
const state = readState();
const fake = createFakeRedis();
const sockets = [];
let servers = [];
let people;

const waitFor = async (check, timeoutMs = 15000) => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const value = await check();
        if (value || Date.now() > deadline) return value;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => { setTimeout(resolve, 100); });
    }
};

const connect = (server, session) => new Promise((resolve, reject) => {
    const socket = io(`${server.baseURL}/userid_${state.companyId}_${session.uid}`, {
        transports: ['websocket'], auth: { token: session.accessToken }, query: { userRole: 1 }, reconnection: false, timeout: 10000,
    });
    sockets.push(socket);
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
});

beforeAll(async () => {
    await fake.start();
    const env = { REDIS_URL: process.env.TEST_REDIS_URL || fake.url(), REDIS_KEY_PREFIX: `int${process.pid}`, JWT_SECRET: crypto.randomBytes(32).toString('hex'), MEMBERSHIP_CACHE_TTL_SECONDS: '600' };
    for (const name of ['one', 'two']) {
        // One after the other: the first applies the migrations.
        // eslint-disable-next-line no-await-in-loop
        servers.push(await startServer({ mongoUrl: resolveMongoUrl(), logFile: path.join(STATE_DIR, `two-servers-${name}.log`), env }));
    }
    people = await Promise.all(servers.map((server) => loginAs('owner', { state: { ...state, baseURL: server.baseURL } })));
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
    sockets.forEach((socket) => socket.close());
    await Promise.all(servers.map((server) => server.stop()));
    await fake.stop();
}, 60000);

const newTask = async (session) => {
    const project = await createProject(session.api, { assigneeIds: [session.uid], createdBy: session.uid });
    const task = await createTask(session.api, { project, name: `two servers ${uniqueSuffix()}`, user: { userId: session.uid, role: 'owner' }, companyOwnerId: session.uid });
    return { project, task };
};

const setPriority = (session, project, task, priority) => session.api.patch('/api/v2/tasks', {
    action: 'updatePriority',
    firebaseObj: { Task_Priority: priority },
    projectData: { _id: String(project._id), ProjectName: project.ProjectName, CompanyId: state.companyId },
    taskData: { _id: String(task._id), ProjectID: String(project._id), sprintId: task.sprintId },
    priorityObj: { taskId: String(task._id), taskName: task.TaskName || '', priorityName: 'MEDIUM', newPriorityName: priority },
    userData: { Employee_Name: 'E2E', id: session.uid, companyOwnerId: session.uid },
    isUpdateTask: true,
});

describe('two servers on one Redis', () => {
    it('both say Redis is connected on the Instance page, and neither shows its address', async () => {
        for (const { api } of people) {
            // eslint-disable-next-line no-await-in-loop
            const health = await api.get('/api/v2/instance/health');
            expect(health.body.data.cache).toMatchObject({ configured: true, connected: true });
            expect(JSON.stringify(health.body)).not.toContain('redis://');
        }
    });

    it('accept a session made on the other one', async () => {
        const [, two] = servers;
        const res = await fetch(`${two.baseURL}/api/v2/instance/health`, { headers: { authorization: `Bearer ${people[0].accessToken}`, companyid: state.companyId } });
        expect(res.status).toBe(200);
    });

    it('show a task changed on one to a browser on the other', async () => {
        const { project, task } = await newTask(people[0]);
        const socket = await connect(servers[1], people[1]);
        const heard = [];
        socket.on('taskDetail_taskUpdate', (payload) => heard.push(payload));
        socket.emit('joinTaskDetail', { taskId: String(task._id), socketId: socket.id });
        await new Promise((resolve) => { setTimeout(resolve, 500); });

        expect((await setPriority(people[0], project, task, 'HIGH')).body.status).toBe(true);
        expect(await waitFor(() => heard.some((payload) => JSON.stringify(payload).includes('"Task_Priority":"HIGH"')))).toBe(true);
    });

    it('turn a removed member away on the other one within five seconds', async () => {
        const [one, two] = servers;
        const { api } = people[0];
        const email = `leaver.${uniqueSuffix()}@e2e.alianhub.test`;
        const member = await inviteMember({ baseURL: one.baseURL, ownerApi: api, companyId: state.companyId, role: 'member', email, firstName: 'Lee', lastName: 'Leaver' });
        const { accessToken } = await login(one.baseURL, email);
        const statusOn = async ({ baseURL }) => (await fetch(`${baseURL}/api/v1/project`, { headers: { authorization: `Bearer ${accessToken}`, companyid: state.companyId } })).status;
        expect([await statusOn(one), await statusOn(two)]).toEqual([200, 200]);

        expect((await api.put('/api/v1/members', { id: member.companyUserId, data: { isDelete: true, isTrackerUser: false } })).body.status).toBe(true);
        const removedAt = Date.now();
        expect(await statusOn(one)).not.toBe(200);
        expect(await waitFor(async () => (await statusOn(two)) !== 200, 8000)).toBe(true);
        expect(Date.now() - removedAt).toBeLessThan(6000);
    });

    it('follow maintenance turned on at the other one', async () => {
        const [one, two] = people;
        await one.api.post('/api/v2/instance/maintenance', { on: true });
        expect(await waitFor(async () => (await two.api.get('/api/v2/instance/health')).body.data?.maintenance)).toBe(true);
        await one.api.post('/api/v2/instance/maintenance', { on: false });
        expect(await waitFor(async () => (await two.api.get('/api/v2/instance/health')).body.data?.maintenance === false)).toBe(true);
    });

    it('leave the other one working when one stops', async () => {
        await servers[0].stop();
        servers = [servers[1]];
        const { project, task } = await newTask(people[1]);
        expect((await setPriority(people[1], project, task, 'HIGH')).body.status).toBe(true);
    });
});
