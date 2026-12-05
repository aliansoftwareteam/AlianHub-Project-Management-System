const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const { isNarrowed } = require('../../Config/tokenNarrowing');
const logger = require('../../Config/loggerConfig');
const { getProvider } = require('../AICore/llmProvider');
const { FEATURES } = require('../AICore/features');
const { pageReachFilter } = require('../Pages/helpers/pageRules');
const { hiddenSprintFilter } = require('../Sprints/helpers/sprintVisibility');
const { openProjects } = require('./ask');
const visibleSet = require('../Knowledge/visibleSet');

/* Threads are private to the person who asked, admins included. A turn stores only the ids of what it
 * cited; reading a thread back resolves each one under the reader's access of the day. */

const LIMITS = Object.freeze({ THREADS: 50, TURNS: 30, CONTEXT_TURNS: 6, CONTEXT_CHARS: 2000, TITLE: 120, NAMED_TITLE: 60, NAME_ANSWER_CHARS: 600, NAME_QUESTIONS: 3, NAME_TOKENS: 24 });

const NAME_SYSTEM = `Name this conversation for a list of past chats.
- Answer with the name alone: 2 to 6 words, no quotes, no full stop, no emoji.
- Write it in the language of the questions.
- Say what it is about, not what was asked: "Overdue tasks", not "Which of my tasks are overdue".`;

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const UNAUTHENTICATED = 'companyId and an authenticated user are required.';
/* A thread spans every project its owner could open when they asked, so no project list can hold it. */
const TOKEN_REFUSED = 'This token is limited to some projects, and Ask threads cannot be held to them. Use a token that is not limited to projects.';
const NOT_FOUND = 'That thread does not exist, or it is not yours.';

const store = (companyId, data, method) => MongoDbCrudOpration(String(companyId), { type: SCHEMA_TYPE.ASK_THREADS, data }, method);

const titleOf = (text) => String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, LIMITS.TITLE);

const refuse = (res, statusCode, code, statusText) => res.status(statusCode).send({ status: false, statusText, code });

const refuseThread = (res) => refuse(res, 404, 'thread_not_found', NOT_FOUND);

/* Every refusal is sent here; a null means the caller already answered. */
const callerOf = (req, res) => {
    const companyId = String(req.headers['companyid'] || '');
    const uid = req.uid ? String(req.uid) : '';
    if (!companyId || !uid) {
        refuse(res, 401, 'unauthenticated', UNAUTHENTICATED);
        return null;
    }
    if (isNarrowed(req.apiToken)) {
        refuse(res, 403, 'token_limited_to_projects', TOKEN_REFUSED);
        return null;
    }
    return { companyId, uid };
};

const ownFilter = (id, uid) => (OBJECT_ID.test(String(id || '')) ? { _id: new mongoose.Types.ObjectId(String(id)), ownerId: String(uid) } : null);

const findThread = async (companyId, uid, id) => {
    const where = ownFilter(id, uid);
    return where ? store(companyId, [where, null, { lean: true }], 'findOne') : null;
};

const historyOf = (thread) => (thread && Array.isArray(thread.turns) ? thread.turns : [])
    .filter((turn) => turn && turn.question && turn.answer)
    .slice(-LIMITS.CONTEXT_TURNS)
    .flatMap((turn) => [
        { role: 'user', content: String(turn.question) },
        { role: 'assistant', content: String(turn.answer).slice(0, LIMITS.CONTEXT_CHARS) },
    ]);

const lastQuestionOf = (thread) => {
    const turns = (thread && thread.turns) || [];
    return turns.length ? String(turns[turns.length - 1].question || '') : '';
};

// Pinned first, the latest pin on top; a thread never pinned has no pinnedAt, which sorts last.
const LIST_ORDER = Object.freeze({ pinnedAt: -1, lastTurnAt: -1 });

/* The thread just started is always kept; of the rest, the oldest unpinned go first, and a pinned one only once
 * every other thread is pinned. */
const pruneThreads = async (companyId, uid, keepId) => {
    const where = { ownerId: uid, _id: { $ne: keepId } };
    const extra = await store(companyId, [where, '_id', { sort: LIST_ORDER, skip: LIMITS.THREADS - 1, lean: true }], 'find');
    if (!extra || !extra.length) return;
    await store(companyId, [{ _id: { $in: extra.map((t) => t._id) }, ownerId: uid }], 'deleteMany');
};

/* Appends to `thread`, or starts one; answers the thread id. */
const appendTurn = async (companyId, uid, thread, turn) => {
    const owner = String(uid);
    if (thread) {
        const turns = [...(thread.turns || []), turn].slice(-LIMITS.TURNS);
        await store(companyId, [{ _id: thread._id, ownerId: owner }, { $set: { turns, turnCount: turns.length, lastTurnAt: turn.createdAt } }], 'updateOne');
        return String(thread._id);
    }
    const saved = await store(companyId, { ownerId: owner, title: titleOf(turn.question), titleBy: 'question', turns: [turn], turnCount: 1, lastTurnAt: turn.createdAt }, 'save');
    await pruneThreads(companyId, owner, saved._id).catch((error) => logger.error(`ask threads prune for ${owner}: ${error.message}`));
    return String(saved._id);
};

const needsName = (thread) => !thread || !['model', 'person'].includes(thread.titleBy);

const cleanName = (text) => String(text == null ? '' : text)
    .split('\n')[0]
    .replace(/^(title|name)\s*:\s*/i, '')
    .replace(/\[[^\]\n]*\]/g, '')
    .replace(/^["'`*“‘\s]+|["'`*”’.!?\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.NAMED_TITLE);

/* The model names the thread from its first questions and the latest answer. Answers '' when no name was saved:
 * the thread keeps the title it had, and a name the person gave in the meantime is never replaced. */
const nameThread = async ({ companyId, uid, threadId, thread, question, answer }) => {
    const where = ownFilter(threadId, uid);
    if (!where || !answer) return '';
    const asked = [...((thread && thread.turns) || []).map((turn) => turn.question), question]
        .filter(Boolean)
        .slice(0, LIMITS.NAME_QUESTIONS);
    const result = await getProvider().chat({
        systemPrompt: NAME_SYSTEM,
        messages: [{ role: 'user', content: `QUESTIONS:\n${asked.map((q) => `- ${q}`).join('\n')}\n\nANSWER:\n${String(answer).slice(0, LIMITS.NAME_ANSWER_CHARS)}` }],
        maxTokens: LIMITS.NAME_TOKENS,
        temperature: 0.2,
        spend: { feature: FEATURES.ASK, companyId, userId: uid },
    });
    const title = cleanName(result && result.content);
    if (!title) return '';
    const saved = await store(companyId, [{ ...where, titleBy: { $nin: ['model', 'person'] } }, { $set: { title, titleBy: 'model' } }], 'updateOne');
    return saved && saved.modifiedCount ? title : '';
};

const objectIds = (ids) => ids.map((id) => new mongoose.Types.ObjectId(id));

const idsOfKind = (cites, kind) => [...new Set(cites.filter((c) => c.kind === kind).map((c) => String(c.sourceId)).filter((id) => OBJECT_ID.test(id)))];

const PASSAGE_KINDS = ['comment', 'transcript', 'guide', 'file'];

/* A cited passage of the knowledge store is named by its source row, so it is read again the way retrieval reads
 * it: from the live row, under what the reader may retrieve today. A reader with no role here retrieves nothing. */
const openPassages = async (companyId, uid, cites) => {
    const wanted = new Map(cites.filter((c) => PASSAGE_KINDS.includes(c.kind) && c.sourceId).map((c) => [`${c.kind}:${String(c.sourceId)}`, c]));
    if (!wanted.size) return [];
    try {
        const set = await visibleSet.resolveVisibleSet({ companyId, caller: { kind: 'user', userId: uid }, scope: { sourceTypes: PASSAGE_KINDS } });
        return await visibleSet.recheck({ set, passages: [...wanted.values()].map((c) => ({ sourceType: c.kind, sourceId: String(c.sourceId), title: '', updatedAt: null })) });
    } catch (error) {
        if (error instanceof visibleSet.RetrievalRefused) return [];
        throw error;
    }
};

/* What the reader can open today of what was cited, by `kind:id`: tasks, pages and projects from their rows,
 * passages through retrieval's own re-read. Only a task and a page have a page of their own to link to. */
const openSources = async (companyId, uid, cites) => {
    const taskIds = idsOfKind(cites, 'task');
    const pageIds = idsOfKind(cites, 'page');
    const citedProjects = idsOfKind(cites, 'project');
    const found = new Map();
    (await openPassages(companyId, uid, cites)).forEach((p) => found.set(`${p.sourceType}:${p.sourceId}`, { title: String(p.title || ''), projectId: '', project: '' }));
    if (!taskIds.length && !pageIds.length && !citedProjects.length) return found;
    const projects = await openProjects(companyId, uid);
    const projectIds = projects.map((p) => String(p._id));
    if (!projectIds.length) return found;
    const nameById = Object.fromEntries(projects.map((p) => [String(p._id), p.ProjectName || '']));
    const [tasks, pages] = await Promise.all([
        taskIds.length ? MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.TASKS,
            data: [{ _id: { $in: objectIds(taskIds) }, deletedStatusKey: { $ne: 1 }, mainChat: { $ne: true }, ProjectID: { $in: projectIds }, ...(await hiddenSprintFilter(companyId, uid, projectIds)) }, 'TaskName ProjectID', { lean: true }],
        }, 'find') : [],
        pageIds.length ? MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PAGES,
            data: [{ _id: { $in: objectIds(pageIds) }, deletedStatusKey: { $ne: 1 }, ...pageReachFilter({ uid, projectIds }) }, 'title ProjectID', { lean: true }],
        }, 'find') : [],
    ]);
    const add = (kind, row, title) => found.set(`${kind}:${String(row._id)}`, { title: String(title || ''), projectId: String(row.ProjectID || ''), project: nameById[String(row.ProjectID)] || '' });
    (tasks || []).forEach((t) => add('task', t, t.TaskName));
    (pages || []).forEach((p) => add('page', p, p.title));
    projects.filter((p) => citedProjects.includes(String(p._id))).forEach((p) => add('project', { _id: p._id, ProjectID: p._id }, p.ProjectName));
    return found;
};

const citedView = (cite, found) => {
    const open = found.get(`${cite.kind}:${String(cite.sourceId)}`);
    return {
        kind: cite.kind,
        id: String(cite.sourceId),
        ref: cite.ref || '',
        title: open ? open.title : '',
        project: open ? open.project : '',
        projectId: open ? open.projectId : '',
        available: Boolean(open),
    };
};

/* GET /api/v1/ai/ask/threads */
const listThreads = async (req, res) => {
    try {
        const caller = callerOf(req, res);
        if (!caller) return undefined;
        const rows = await store(caller.companyId, [{ ownerId: caller.uid }, 'title turnCount lastTurnAt pinnedAt', { sort: LIST_ORDER, limit: LIMITS.THREADS, lean: true }], 'find');
        return res.send({
            status: true,
            data: {
                threads: (rows || []).map((t) => ({ id: String(t._id), title: t.title || '', turns: Number(t.turnCount) || 0, lastTurnAt: t.lastTurnAt || null, pinnedAt: t.pinnedAt || null })),
                limits: { threads: LIMITS.THREADS, turns: LIMITS.TURNS },
            },
        });
    } catch (error) {
        logger.error(`ask threads list: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* GET /api/v1/ai/ask/threads/:id */
const getThread = async (req, res) => {
    try {
        const caller = callerOf(req, res);
        if (!caller) return undefined;
        const thread = await findThread(caller.companyId, caller.uid, req.params && req.params.id);
        if (!thread) return refuseThread(res);
        const turns = thread.turns || [];
        const found = await openSources(caller.companyId, caller.uid, turns.flatMap((turn) => turn.cited || []));
        return res.send({
            status: true,
            data: {
                id: String(thread._id),
                title: thread.title || '',
                turns: turns.map((turn) => ({
                    turnId: turn.turnId,
                    question: turn.question,
                    answer: turn.answer || '',
                    mode: turn.mode || 'ask',
                    model: turn.model || '',
                    createdAt: turn.createdAt,
                    cited: (turn.cited || []).map((cite) => citedView(cite, found)),
                    ...(turn.proposals && turn.proposals.length ? { proposals: turn.proposals.map(String) } : {}),
                })),
            },
        });
    } catch (error) {
        logger.error(`ask thread read: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* PUT /api/v1/ai/ask/threads/:id  body: { title?, pinned? } — renames, pins or unpins; at least one is required. */
const updateThread = async (req, res) => {
    try {
        const caller = callerOf(req, res);
        if (!caller) return undefined;
        const where = ownFilter(req.params && req.params.id, caller.uid);
        if (!where) return refuseThread(res);
        const body = req.body || {};
        const renaming = Object.prototype.hasOwnProperty.call(body, 'title');
        const pinning = Object.prototype.hasOwnProperty.call(body, 'pinned');
        if (!renaming && !pinning) return refuse(res, 400, 'nothing_to_change', 'Send a title or pinned.');
        if (pinning && typeof body.pinned !== 'boolean') return refuse(res, 400, 'pinned_not_boolean', 'pinned must be true or false.');
        const title = renaming ? titleOf(body.title) : '';
        if (renaming && !title) return refuse(res, 400, 'title_required', 'Name the thread first.');
        const pinnedAt = pinning && body.pinned ? new Date() : null;
        const set = {
            ...(renaming ? { title, titleBy: 'person' } : {}),
            ...(pinning ? { pinnedAt } : {}),
        };
        const result = await store(caller.companyId, [where, { $set: set }], 'updateOne');
        if (!result || !result.matchedCount) return refuseThread(res);
        return res.send({
            status: true,
            statusText: 'Saved.',
            data: { id: String(req.params.id), ...(renaming ? { title } : {}), ...(pinning ? { pinnedAt } : {}) },
        });
    } catch (error) {
        logger.error(`ask thread update: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

/* DELETE /api/v1/ai/ask/threads/:id */
const deleteThread = async (req, res) => {
    try {
        const caller = callerOf(req, res);
        if (!caller) return undefined;
        const where = ownFilter(req.params && req.params.id, caller.uid);
        if (!where) return refuseThread(res);
        const result = await store(caller.companyId, [where], 'deleteOne');
        if (!result || !result.deletedCount) return refuseThread(res);
        return res.send({ status: true, statusText: 'Deleted.', data: { id: String(req.params.id) } });
    } catch (error) {
        logger.error(`ask thread delete: ${error.message}`);
        return res.status(500).send({ status: false, statusText: error.message });
    }
};

const validOwner = (userId) => {
    const id = String(userId || '').trim();
    if (!OBJECT_ID.test(id)) throw new Error('Erasing Ask threads needs a valid user id.');
    return id;
};

/* Erasure by person (Knowledge/controls): answers how many threads went. */
const eraseOwner = async (companyId, userId) => {
    const result = await store(companyId, [{ ownerId: validOwner(userId) }], 'deleteMany');
    return (result && result.deletedCount) || 0;
};

const hasThreads = async (companyId, userId) => Boolean(await store(companyId, [{ ownerId: validOwner(userId) }, '_id', { lean: true }], 'findOne'));

module.exports = {
    LIMITS, callerOf, findThread, historyOf, lastQuestionOf, appendTurn, needsName, nameThread, cleanName, listThreads, getThread, updateThread, deleteThread, eraseOwner, hasThreads, openSources, citedView,
};
