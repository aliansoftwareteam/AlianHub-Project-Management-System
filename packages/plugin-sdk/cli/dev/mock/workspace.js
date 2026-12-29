const DAY_MS = 24 * 60 * 60 * 1000;

const idOf = (kind, n) => `${kind}${String(n).padStart(24 - kind.length, '0')}`;

const STATUSES = {
    todo: { text: 'To Do', key: 1, value: 'todo', type: 'default_active' },
    doing: { text: 'In Progress', key: 2, value: 'in_progress', type: 'active' },
    done: { text: 'Done', key: 3, value: 'done', type: 'close' },
};

/** What the mock answers with. The shapes are the ones AlianHub sends; the people and the work are made up. */
export function createWorkspace(now = new Date()) {
    const at = (days, hours = 0) => new Date(now.getTime() + (days * DAY_MS) + (hours * 60 * 60 * 1000)).toISOString();

    const people = ['Alex Example', 'Sam Example', 'Robin Example'].map((name, i) => ({ userId: idOf('a', i + 1), name, roleType: i + 1 }));
    const [alex, sam, robin] = people.map((person) => person.userId);

    const projects = [
        ['Website relaunch', 'WEB', false, at(-30), at(20)],
        ['Mobile app', 'APP', false, at(-10), null],
        ['Hiring', 'HIRE', true, null, null],
    ].map(([ProjectName, ProjectCode, isPrivateSpace, StartDate, DueDate], i) => ({
        _id: idOf('b', i + 1), ProjectName, ProjectCode, isPrivateSpace, status: 'active', StartDate, DueDate,
    }));

    let count = 0;
    const task = (project, TaskName, status, AssigneeUserId, DueDate, Task_Priority) => {
        count += 1;
        return {
            _id: idOf('e', count),
            TaskName,
            TaskKey: `${projects[project].ProjectCode}-${count}`,
            ProjectID: projects[project]._id,
            sprintId: idOf('d', project + 1),
            status: STATUSES[status],
            statusType: STATUSES[status].type,
            AssigneeUserId,
            DueDate,
            Task_Priority,
            createdAt: at(-14 + count),
            updatedAt: at(-1, count),
        };
    };
    const tasks = [
        task(0, 'Write the text for the new home page', 'doing', [alex], at(-2), 'HIGH'),
        task(0, 'Move the old blog posts', 'todo', [alex, sam], at(3), 'MEDIUM'),
        task(0, 'Choose the photos', 'todo', [sam], at(5), 'LOW'),
        task(0, 'Set up the new domain', 'done', [alex], at(-6), 'HIGH'),
        task(1, 'Design the sign-in screen', 'doing', [robin], at(1), 'HIGH'),
        task(1, 'Fix the crash on <older> phones & tablets', 'todo', [alex], at(0), 'HIGH'),
        task(1, 'Collect feedback from the first testers', 'todo', [alex, robin], null, 'MEDIUM'),
        task(2, 'Plan the interviews', 'todo', [sam, robin], at(9), 'MEDIUM'),
    ];

    let comments = 0;
    const comment = (index, message, userId, createdAt) => {
        comments += 1;
        return { _id: idOf('f', comments), message, taskId: tasks[index]._id, projectId: tasks[index].ProjectID, userId, createdAt };
    };

    return {
        companyId: idOf('c', 1),
        userId: alex,
        people,
        projects,
        tasks,
        comments: [
            comment(0, 'The first draft is ready to read.', alex, at(-3)),
            comment(0, 'Looks good. Can the headline be shorter?', sam, at(-2)),
            comment(5, 'It happens when the phone has little memory left.', robin, at(-1)),
        ],
    };
}
