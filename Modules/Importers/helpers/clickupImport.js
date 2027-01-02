/* The reads and writes around a ClickUp import's plan: who may be named, which fields the project has, the definitions
 * the plan creates, and the comments and links written once the tasks exist. */
const mongoose = require('mongoose');
const logger = require('../../../Config/loggerConfig');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const { removeCache } = require('../../../utils/commonFunctions');
const { canEditProject, canReadProject } = require('../../../Config/projectAccess');
const { canSeeSprintById } = require('../../Sprints/helpers/sprintVisibility');
const { getRoleType, isPrivileged } = require('../../../Config/permissionGuard');
const { fieldInsertFrom } = require('../../CustomField/helpers/fieldWrite');
const { isTaskFieldOf } = require('../../CustomField/helpers/fieldValueInput');
const { recordFieldCreated } = require('../../CustomField/helpers/customFieldHistory');
const { findCompanyMembers } = require('./companyMembers');
const { saveImportedComments } = require('./importComments');
const { transformClickUpRows } = require('./clickupRules');
const { fieldDefinitionFrom, namedPeople } = require('./clickupFields');
const { planClickUpList, stateAfter, mergeSummaries, fieldsSummary } = require('./clickupPlan');
const { existingIn, updateStoredTasks } = require('./reimport');

// The keys the web app checks before it offers the field form and the comment box.
const FIELD_EDIT = [['project.project_custom_field', 'task.task_custom_field']];
const COMMENT = ['task.task_comment'];
const EVERYTHING = Object.freeze({ fields: true, comments: true });
const SOURCE = 'clickup';
const LINK_KIND = 'link';

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const lower = (value) => String(value === undefined || value === null ? '' : value).trim().toLowerCase();
const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);
const failed = (what) => (error) => logger.error(`[importers] ${what}: ${(error && error.message) || error}`);

const detailsAccess = async (companyId, uid, projectId) => {
    const [fields, comments] = await Promise.all([
        canEditProject(companyId, uid, projectId, FIELD_EDIT),
        canEditProject(companyId, uid, projectId, COMMENT),
    ]);
    return { fields: fields.allowed === true, comments: comments.allowed === true };
};

/* Each email the file names, as a member of the company and as a member who can open the project. A project that does
 * not exist yet has no one it hides from. */
const peopleDirectory = async (companyId, projectId, emails) => {
    const wanted = [...new Set(emails.map(lower).filter((email) => email.includes('@')))];
    const members = wanted.length
        ? await findCompanyMembers(companyId, { Employee_Email: { $in: wanted } }, { _id: 1, Employee_Email: 1 })
        : [];
    const memberIdByEmail = new Map(members.map((member) => [lower(member.Employee_Email), String(member._id)]));
    const openIdByEmail = new Map();
    for (const [email, id] of memberIdByEmail) {
        if (!projectId || (await canReadProject(companyId, id, projectId)).allowed) openIdByEmail.set(email, id);
    }
    return { memberIdByEmail, openIdByEmail };
};

/* A comment written in the app is always its sender's. An import keeps a member as the author of their own ClickUp
 * comments only when an owner or admin runs it; anyone else's import keeps each comment under the importing person,
 * led by the author's name, so a file cannot put words under a colleague's name. */
const commentAuthors = async (companyId, uid, { memberIdByEmail }) => {
    if (isPrivileged(await getRoleType(companyId, uid))) return memberIdByEmail;
    return new Map([...memberIdByEmail].filter(([, id]) => id === String(uid)));
};

/* The members the tasks may be put under as their creators, under the same rule as the author of a comment. A creator is
 * told of changes to the task, so one who cannot open the project or the list is left out. */
const creatorsOf = async (companyId, tasks, sprintId, { authorIdByEmail, openIdByEmail }) => {
    const creators = new Map();
    for (const email of new Set(tasks.map((task) => task.creatorEmail))) {
        const id = openIdByEmail.has(email) && authorIdByEmail.get(email);
        if (id && (isPrivileged(await getRoleType(companyId, id)) || (await canSeeSprintById(companyId, id, sprintId)))) creators.set(email, id);
    }
    return creators;
};

const namedPeopleOf = async (companyId, uid, projectId, emails) => {
    const people = await peopleDirectory(companyId, projectId, emails);
    return { ...people, authorIdByEmail: await commentAuthors(companyId, uid, people) };
};

const emailsNamedIn = (columns, tasks) => [
    ...tasks.flatMap((task) => task.memberEmails || []),
    ...tasks.map((task) => task.creatorEmail).filter(Boolean),
    ...tasks.flatMap((task) => (task.comments || []).map((comment) => comment.email)),
    ...namedPeople(columns, tasks),
];

const projectFieldDefinitions = async (companyId, projectId) => {
    const found = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.CUSTOM_FIELDS, data: [{ type: 'task' }] }, 'find');
    return (found || []).map(plain).filter((definition) => isTaskFieldOf(definition, projectId)).map((definition) => ({ ...definition, _id: String(definition._id) }));
};

const tagNamesOf = (project) => ((project && project.tagsArray) || []).map((tag) => tag && tag.tagName).filter(Boolean);

const dropColumn = (column) => Object.assign(column, { action: 'skipped', reason: 'failed', dropped: column.dropped + column.set, set: 0 });

/* Saves the definitions the plan creates and the options it adds, then puts each value on its task under the id of
 * its field. A definition that could not be saved takes its column's values with it, and the summary says so. A new
 * definition is marked with the import job: the field form refuses the mark, so it is written beside the insert. */
const saveFieldPlan = async (companyId, { fieldPlan, projectId, actorId, jobId }) => {
    // Required here: the field controller pulls in the formula engine.
    const { insertCustomFieldPromise } = require('../../CustomField/controller');
    for (const column of fieldPlan.columns) {
        try {
            if (column.action === 'create') {
                const saved = plain(await insertCustomFieldPromise(fieldInsertFrom(fieldDefinitionFrom(column.definition, { projectId, userId: actorId })), 'save', companyId));
                column.definition = { ...column.definition, _id: String(saved._id) };
                await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.CUSTOM_FIELDS, data: [{ _id: oid(saved._id) }, { $set: { importJobId: oid(jobId) } }] }, 'updateOne').catch(failed('field mark'));
                recordFieldCreated({ companyId, field: saved, actorId }).catch(failed('field history'));
            } else if (column.action === 'reuse' && column.addedOptions.length) {
                await MongoDbCrudOpration(companyId, {
                    type: SCHEMA_TYPE.CUSTOM_FIELDS,
                    data: [{ _id: oid(column.definition._id) }, { $set: { fieldOptions: column.definition.fieldOptions, updatedAt: new Date() } }],
                }, 'updateOne');
                removeCache(`customField:${companyId}`);
            }
        } catch (error) {
            failed(`field "${column.name}" not saved`)(error);
            dropColumn(column);
        }
    }
    fieldPlan.values.forEach((entries, task) => {
        const held = entries.filter(({ column }) => ['create', 'reuse'].includes(column.action));
        if (held.length) task.customField = Object.fromEntries(held.map(({ column, detail }) => [String(column.definition._id), { ...detail, _id: String(column.definition._id) }]));
    });
};

/* The attachment links of each created task. Nothing is fetched: the link points at the file where ClickUp holds it. */
const saveLinks = async (companyId, rows, actorId) => {
    let saved = 0;
    for (const row of rows) {
        if (!row.createdTaskId || !Array.isArray(row.links) || !row.links.length) continue;
        const links = row.links.map((link) => ({
            _id: new mongoose.Types.ObjectId(), url: link.url, kind: LINK_KIND, label: link.label, addedBy: actorId, actorType: 'human', agentId: null, addedAt: new Date(),
        }));
        try {
            await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.TASKS, data: [{ _id: oid(row.createdTaskId) }, { $set: { links } }] }, 'updateOne');
            saved += links.length;
        } catch (error) {
            failed(`links of task ${row.createdTaskId} not saved`)(error);
        }
    }
    return saved;
};

/* Reads what the rows find already in the project, then plans the import of one list against the project as it is.
 * Nothing is written. `fresh` are the rows to create and `updates` the rows whose task is already here and takes the
 * file's values; `storedParents` lets a new row go under a task that is already here. */
const planClickUpImport = async (companyId, { actor, project, tasks, columns, unnamedAssignees, addsTags, existingMode }) => {
    const projectId = String(project._id);
    const actorId = String(actor.id);
    const allowed = { ...(await detailsAccess(companyId, actorId, projectId)), tags: addsTags };
    const people = await namedPeopleOf(companyId, actorId, projectId, emailsNamedIn(columns, tasks));
    const state = { projectId, definitions: await projectFieldDefinitions(companyId, projectId), tags: tagNamesOf(project) };
    const existing = await existingIn(companyId, projectId, tasks, existingMode);
    const plan = planClickUpList({ tasks, columns, unnamedAssignees, state, people, allowed, existing });
    return { ...plan, projectId, actorId, actor, allowed, people, existing, storedParents: existing.stored };
};

/* Carries the plan out: saves the field definitions and puts the field values and assignees on the rows. `afterCreate`
 * writes what needs the created task ids, updates the tasks that were already here, and answers the final summary.
 * `skippedCells` fills as the tasks that were already here are updated: see updateStoredTasks. */
const prepareClickUpDetails = async (companyId, { plan, project, sprint, statusArray, knowsStatus, jobId }) => {
    const { projectId, actorId, actor, allowed, people, existing } = plan;
    const skippedCells = [];
    const planned = [...plan.fresh, ...plan.updates];

    await saveFieldPlan(companyId, { fieldPlan: plan.fieldPlan, projectId, actorId, jobId });
    const creators = await creatorsOf(companyId, planned, sprint.id, people);
    planned.forEach((task) => {
        task.AssigneeUserId = plan.assignees.get(task) || [];
        task.Task_Leader = creators.get(task.creatorEmail) || task.Task_Leader;
        delete task.memberEmails;
        delete task.creatorEmail;
    });

    const afterCreate = async ({ createdRows, droppedFieldValues = 0 }) => {
        const again = await updateStoredTasks(companyId, { rows: plan.updates, project, actor, statusArray, knowsStatus });
        skippedCells.push(...again.skippedCells);
        const links = await saveLinks(companyId, createdRows, actorId);
        const commented = [...createdRows, ...plan.updates];
        const comments = allowed.comments
            ? await saveImportedComments(companyId, { source: SOURCE, project, sprint, rows: commented, actorId, jobId, authorIdByEmail: people.authorIdByEmail, knownKeys: existing.commentKeys })
            : 0;
        const fields = fieldsSummary(plan.fieldPlan);
        const expected = plan.summary.comments;
        return {
            ...plan.summary,
            links,
            fields: { ...fields, valuesDropped: fields.valuesDropped + droppedFieldValues + again.droppedFieldValues },
            comments: { ...expected, imported: comments, skipped: expected.skipped + (expected.imported - comments), reason: expected.reason || (comments < expected.imported ? 'failed' : '') },
            existing: { ...plan.summary.existing, updated: again.updated },
        };
    };
    return { unmatchedPeople: plan.summary.people.unmatched, afterCreate, skippedCells };
};

/* What importing the whole file would do, list by list as the import runs, with nothing written. Into an existing
 * project each list finds the fields and tags the one before it added; as new projects each list starts empty. */
const previewClickUpPlan = async (companyId, uid, { rows, lists, project, addsTags, existingMode }) => {
    const projectId = project ? String(project._id) : '';
    const allowed = project ? { ...(await detailsAccess(companyId, uid, projectId)), tags: addsTags } : { ...EVERYTHING, tags: true };
    const read = (listRows) => transformClickUpRows({ rows: listRows, statusFor: (name) => name, leaderId: String(uid) });
    const whole = read(rows);
    const people = await namedPeopleOf(companyId, uid, projectId, emailsNamedIn(whole.fields, whole.tasks));
    const empty = { projectId, definitions: project ? await projectFieldDefinitions(companyId, projectId) : [], tags: tagNamesOf(project) };
    const existing = await existingIn(companyId, projectId, whole.tasks, existingMode);

    let state = empty;
    const summaries = lists.map((list) => {
        const { tasks, fields, unnamedAssignees } = read(list.rowIndexes.map((index) => rows[index]));
        const plan = planClickUpList({ tasks, columns: fields, unnamedAssignees, state, people, allowed, existing });
        if (project) state = stateAfter(state, plan);
        return plan.summary;
    });
    return { plan: mergeSummaries(summaries), alreadyImported: summaries.map((summary) => summary.existing.skipped + summary.existing.updated) };
};

module.exports = { planClickUpImport, prepareClickUpDetails, previewClickUpPlan };
