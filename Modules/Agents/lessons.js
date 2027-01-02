const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { HEX_ID } = require('../../utils/mongo-handler/objectIdKeys');
const { getRoleType, isPrivileged } = require('../../Config/permissionGuard');
const { ROLE_GUEST } = require('../../Config/roleTypes');
const { canReadProject, canEditProject } = require('../../Config/projectAccess');
const instructionGuard = require('../AICore/instructionGuard');
const persistence = require('../AICore/persistence');
const memory = require('./memory');

// A lesson is a project constraint in agent memory (origin `lesson`), so the project's memory card lists it beside the
// other rules. Only jobs on a computer are told it; an agent on the server is not (memory.contextFor). Its id names
// the project, because a memory row is keyed within one project.

const TEXT_MAX = 500;
const TOLD_MAX = 50;
const ORIGIN = 'lesson';
const KIND = memory.KIND.CONSTRAINT;

const REFUSAL = Object.freeze({
    PROJECT: 'A valid projectId is required.',
    PROJECT_NOT_FOUND: 'Project not found.',
    MAY_NOT_WORK: 'Only a person who works in this project can teach its agents.',
    TEXT: `text must be 1 to ${TEXT_MAX} characters.`,
    INSTRUCTION: 'A lesson must not try to change how the AI follows its rules.',
    BOTH: 'Name an agent or a team, not both.',
    AGENT: 'That agent is not one of yours that runs on a computer.',
    TEAM: 'That team is not one of yours.',
    EXISTS: 'This is already a rule for this project.',
    NOT_FOUND: 'Lesson not found.',
    MAY_NOT_DELETE: 'Only the person who made this lesson, the project owner or a workspace owner or admin can delete it.',
});

const isId = (id) => HEX_ID.test(String(id || ''));
const lessonId = (projectId, key) => `${projectId}.${key}`;
const parseLessonId = (id) => {
    const [projectId, key, ...rest] = String(id || '').split('.');
    return isId(projectId) && key && !rest.length ? { projectId, key } : null;
};
const isLesson = (row) => Boolean(row) && row.kind === KIND && row.source && row.source.origin === ORIGIN;
const isActive = (row) => row.status === memory.STATUS.ACTIVE;

const viewOf = (row, projectId, canDelete) => ({
    _id: lessonId(projectId, row.key), projectId: String(projectId), text: row.text,
    agentId: row.source.agentId || null, teamId: row.source.teamId || null,
    madeBy: row.source.userId || null, madeAt: row.firstSeenAt || null, canDelete,
});

const projectRows = async (companyId, projectId) => {
    await persistence.ready(companyId);
    const items = await persistence.storeFor(companyId).search(['project', String(projectId), 'constraint'], { limit: 500, filter: { status: memory.STATUS.ACTIVE } });
    return items.map((item) => ({
        key: item.key, kind: KIND, text: memory.sanitise((item.value || {}).text), status: (item.value || {}).status || memory.STATUS.ACTIVE,
        source: (item.value || {}).source || null, firstSeenAt: (item.value || {}).firstSeenAt || null,
    })).filter((row) => isLesson(row) && isActive(row) && row.text)
        .sort((a, b) => String(a.firstSeenAt || '').localeCompare(String(b.firstSeenAt || '')));
};

const projectOwnerOf = async (companyId, projectId) => {
    const project = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PROJECTS, data: [{ _id: new mongoose.Types.ObjectId(projectId) }, { projectCreatedBy: 1, personalOwner: 1 }] }, 'findOne');
    return project ? String(project.projectCreatedBy || project.personalOwner || '') : '';
};

const mayDelete = (row, { userId, privileged, projectOwner }) => privileged || String(row.source.userId || '') === String(userId) || (projectOwner && projectOwner === String(userId));

const textOf = (value) => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed || Array.from(trimmed).length > TEXT_MAX) return null;
    return memory.sanitise(trimmed, TEXT_MAX) || null;
};

const scopeOf = async (companyId, userId, { agentId, teamId }) => {
    if (agentId && teamId) return { error: REFUSAL.BOTH, status: 400, code: 'scope' };
    const teams = require('./teams');
    if (agentId) {
        const usable = await teams.usableAgents(companyId, userId);
        return usable.some((agent) => String(agent._id) === String(agentId)) ? { agentId: String(agentId) } : { error: REFUSAL.AGENT, status: 400, code: 'agent' };
    }
    if (teamId) return (await teams.ownTeam(companyId, userId, teamId)) ? { teamId: String(teamId) } : { error: REFUSAL.TEAM, status: 400, code: 'team' };
    return {};
};

const create = async (companyId, { userId, projectId, text, agentId, teamId }) => {
    if (!isId(projectId)) return { error: REFUSAL.PROJECT, status: 400, code: 'project' };
    if ((await getRoleType(companyId, userId)) === ROLE_GUEST) return { error: REFUSAL.MAY_NOT_WORK, status: 403 };
    const access = await canEditProject(companyId, userId, projectId);
    if (!access.allowed) return access.statusCode === 404 ? { error: REFUSAL.PROJECT_NOT_FOUND, status: 404 } : { error: REFUSAL.MAY_NOT_WORK, status: 403 };
    const clean = textOf(text);
    if (!clean) return { error: REFUSAL.TEXT, status: 400, code: 'text' };
    await instructionGuard.fresh();
    if (memory.hasInstruction(clean)) return { error: REFUSAL.INSTRUCTION, status: 400, code: 'instruction' };
    const scope = await scopeOf(companyId, userId, { agentId: agentId || null, teamId: teamId || null });
    if (scope.error) return scope;
    const existing = await memory.find({ companyId, kind: KIND, scopeId: projectId, key: memory.slug(clean) });
    if (existing && isActive(existing)) return { error: REFUSAL.EXISTS, status: 409, code: 'exists' };
    const row = await memory.remember({ companyId, kind: KIND, scopeId: projectId, text: clean, source: { origin: ORIGIN, userId, ...scope }, restart: true });
    return { lesson: viewOf(row, projectId, true) };
};

const list = async (companyId, { userId, projectId }) => {
    if (!isId(projectId)) return { error: REFUSAL.PROJECT, status: 400, code: 'project' };
    if (!(await canReadProject(companyId, userId, projectId)).allowed) return { error: REFUSAL.PROJECT_NOT_FOUND, status: 404 };
    const [rows, role, projectOwner] = await Promise.all([projectRows(companyId, projectId), getRoleType(companyId, userId), projectOwnerOf(companyId, projectId)]);
    const who = { userId, privileged: isPrivileged(role), projectOwner };
    return { projectId: String(projectId), lessons: rows.map((row) => viewOf(row, projectId, mayDelete(row, who))) };
};

const remove = async (companyId, { userId, id }) => {
    const parsed = parseLessonId(id);
    if (!parsed) return { error: REFUSAL.NOT_FOUND, status: 404 };
    if (!(await canReadProject(companyId, userId, parsed.projectId)).allowed) return { error: REFUSAL.NOT_FOUND, status: 404 };
    const row = await memory.find({ companyId, kind: KIND, scopeId: parsed.projectId, key: parsed.key });
    if (!isLesson(row) || !isActive(row)) return { error: REFUSAL.NOT_FOUND, status: 404 };
    const [role, projectOwner] = await Promise.all([getRoleType(companyId, userId), projectOwnerOf(companyId, parsed.projectId)]);
    if (!mayDelete(row, { userId, privileged: isPrivileged(role), projectOwner })) return { error: REFUSAL.MAY_NOT_DELETE, status: 403 };
    await memory.retire({ companyId, id: memory.idOf(KIND, parsed.key), scopeId: parsed.projectId });
    return { lessonId: lessonId(parsed.projectId, parsed.key), deleted: true };
};

/* The project's lessons a job's lead is told, the newest TOLD_MAX: those for every job, for one of the job's agents, or for its team. */
const forRun = async (companyId, run, read = new Map()) => {
    if (!run || !isId(run.projectId)) return [];
    const agents = new Set([run.agentId, ...(run.helperIds || [])].map(String));
    const projectId = String(run.projectId);
    if (!read.has(projectId)) read.set(projectId, projectRows(companyId, projectId));
    const rows = await read.get(projectId);
    return rows.filter((row) => {
        if (row.source.agentId) return agents.has(String(row.source.agentId));
        if (row.source.teamId) return String(row.source.teamId) === String(run.teamId || '');
        return true;
    }).slice(-TOLD_MAX).map((row) => ({ _id: lessonId(String(run.projectId), row.key), text: row.text }));
};

module.exports = { TEXT_MAX, ORIGIN, REFUSAL, lessonId, parseLessonId, create, list, remove, forRun };
