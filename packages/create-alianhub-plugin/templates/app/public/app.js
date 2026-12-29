import { createApp, languageTag } from './alianhub.js';

const OPEN = ['default_active', 'active'];
const LIMIT = 100;

const message = document.getElementById('message');
const table = document.getElementById('tasks');
const refresh = document.getElementById('refresh');

let app = null;
let loads = 0;

const dueTime = (task) => (task.DueDate ? new Date(task.DueDate).getTime() : Infinity);
const byDueDate = (a, b) => (dueTime(a) < dueTime(b) ? -1 : 1);
const startOfToday = () => new Date().setHours(0, 0, 0, 0);

function cell(...content) {
    const td = document.createElement('td');
    td.append(...content);
    return td;
}

function taskButton(task) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'task';
    button.textContent = `${task.TaskKey} ${task.TaskName}`;
    button.addEventListener('click', () => app.navigate(`/${app.context.companyId}/project/${task.ProjectID}/s/${task.sprintId}/${task._id}`));
    return button;
}

function dueCell(task) {
    if (!task.DueDate) return cell('No date');
    const date = new Intl.DateTimeFormat(languageTag(app.context.locale), { dateStyle: 'medium' }).format(new Date(task.DueDate));
    const isLate = dueTime(task) < startOfToday();
    const td = cell(isLate ? `Overdue: ${date}` : date);
    td.classList.toggle('danger', isLate);
    return td;
}

function rowOf(task, projects) {
    const row = document.createElement('tr');
    const project = projects.find(({ _id }) => _id === task.ProjectID);
    row.append(cell(taskButton(task)), cell(project?.ProjectName || ''), dueCell(task));
    return row;
}

function summaryOf(tasks) {
    if (!tasks.length) return app.context.projectId ? 'You have no open tasks in this project.' : 'You have no open tasks.';
    if (tasks.length === LIMIT) return `These are ${LIMIT} of your open tasks. An app can read ${LIMIT} at a time.`;
    return tasks.length === 1 ? '1 open task' : `${tasks.length} open tasks`;
}

async function load() {
    loads += 1;
    const mine = loads;
    const { userId, projectId } = app.context;
    message.textContent = 'Loading…';
    refresh.disabled = true;
    try {
        const filter = { AssigneeUserId: userId, statusType: OPEN, ...(projectId ? { ProjectID: projectId } : {}) };
        const tasks = await app.getTasks({ filter, limit: LIMIT });
        const ids = [...new Set(tasks.map((task) => task.ProjectID))];
        const projects = ids.length ? await app.getProjects({ filter: { _id: ids }, limit: LIMIT }) : [];
        // The person chose another project while this one was loading.
        if (mine !== loads) return;
        table.tBodies[0].replaceChildren(...tasks.sort(byDueDate).map((task) => rowOf(task, projects)));
        table.hidden = !tasks.length;
        message.textContent = summaryOf(tasks);
    } catch (error) {
        if (mine !== loads) return;
        table.hidden = true;
        message.textContent = `Your tasks could not be loaded. ${error.message}`;
        app.reportError(error, { source: 'load' });
    } finally {
        if (mine === loads) refresh.disabled = false;
    }
}

function showTheme({ theme }) {
    document.documentElement.dataset.theme = theme;
}

try {
    app = await createApp({ reportErrors: true });
    showTheme(app.context);
    app.onContextChange((context, previous) => {
        showTheme(context);
        if (context.projectId !== previous.projectId || context.locale !== previous.locale) load();
    });
    refresh.addEventListener('click', load);
    await load();
} catch (error) {
    message.textContent = error.code === 'not_embedded' ? 'This page works inside AlianHub. Open the app from there.' : error.message;
}
