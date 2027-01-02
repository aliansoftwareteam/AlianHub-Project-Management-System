const { SCHEMA_TYPE } = require("../../Config/schemaType");
const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries");
const { tenantOf } = require("../../Config/tenant");
const { fail } = require("../../Config/respond");
const mongoose = require("mongoose");
const logger = require("../../Config/loggerConfig");
const { emitPageChange } = require('./helpers/pageEvents');
const {
    validatePageInput,
    contentTooLarge,
    htmlToRawText,
    isObjectIdString,
    parseDate,
    nextReviewDate,
    reviewState,
    pageReachFilter,
    pageReachedBy,
    canMakePrivate,
    hideShares,
    sharesOf,
    sharedWithFilter,
} = require('./helpers/pageRules');
const {
    emptyEditorData,
    contentToEditorData,
    blocksToHtml,
    blocksToRawText,
} = require('./helpers/pageContent');
const { composePage, isAiConfigured } = require('./helpers/pageAi');
const { canUsePage, canManageShares, canCreatePageIn, readsDocsOnly } = require('./helpers/pageAccess');
const { normalizeBlockMentions, normalizeMentionHtml } = require('./helpers/pageMentions');
const { PageImageError, receiveImage, storePageImage, unlinkQuietly } = require('./helpers/pageImages');
const { projectAccess, isCompanyAdmin, isCompanyMember, visibleProjectIds } = require('../../Config/contentAccess');
const versionRules = require('./helpers/pageVersionRules');
const pageVersions = require('./helpers/pageVersions');
const pageSettle = require('./helpers/pageSettle');
const { cleanBlocks, cleanHtml } = require('../Tasks/helpers/cleanRichText');
const { readableTaskIds } = require('../Tasks/helpers/taskWritePlacement');
const { namedPeopleRefusal } = require('../../Config/projectPeople');

const LIST_FIELDS = 'title parentPageId ProjectID visibility createdBy linkedTasks updatedBy updatedAt createdAt order '
    + 'isWiki ownerId reviewDate reviewedAt reviewedBy createdByAgent agentName agentStatus rawText sharedWith';
const EXCERPT_LENGTH = 160;

const plain = (page) => (page && typeof page.toObject === 'function' ? page.toObject() : { ...(page || {}) });

const toListRow = (page, uid) => {
    const row = plain(page);
    row.excerpt = String(row.rawText || '').slice(0, EXCERPT_LENGTH);
    delete row.rawText;
    row.reviewState = reviewState(row);
    return hideShares(row, uid);
};

const shownTo = async (companyId, page, uid) => {
    if (!page) return page;
    const row = plain(page);
    const [manages, canEdit, canChangeProperties] = await Promise.all([
        canManageShares(companyId, row, uid),
        canUsePage(companyId, row, uid, { edit: true }),
        canUsePage(companyId, row, uid, { edit: true, named: false }),
    ]);
    const sharedCount = sharesOf(row).length;
    return { ...hideShares(row, uid), canEdit, canChangeProperties, canManageShares: manages, ...(manages ? { sharedCount } : {}) };
};

const AGENT_NAME_MAX = 80;

/* The draft mark of a new doc. Which agent drafted it is said on the request by the agent guard or the agent
 * action that calls the handler, never by the body; a body can only ask for a draft a person then signs off. */
const draftMarkOf = (req) => {
    const agentName = req.agentDraft ? String(req.agentDraft.agentName || '').slice(0, AGENT_NAME_MAX) : '';
    return req.agentDraft || (req.body && req.body.createdByAgent) ? { createdByAgent: true, agentName, agentStatus: 'draft' } : {};
};

/* Whether `uid` can open every one of the tasks; a hidden task and a missing one answer alike. */
const opensEveryTask = async (companyId, uid, taskIds) => {
    const wanted = [...new Set(taskIds.map((id) => String(id).toLowerCase()))];
    return (await readableTaskIds(companyId, uid, wanted)).length === wanted.length;
};

/* Fields a page carries besides its body; shared by create and update. Returns the
 * validated patch, or a reason. */
const readPageMeta = ({ visibility, isWiki, ownerId, reviewDate }) => {
    const patch = {};
    if (visibility !== undefined) patch.visibility = String(visibility) === 'private' ? 'private' : 'project';
    if (isWiki !== undefined) patch.isWiki = Boolean(isWiki);
    if (ownerId !== undefined) {
        if (ownerId !== '' && ownerId !== null && !isObjectIdString(ownerId)) {
            return { reason: 'ownerId must be a valid user id when provided.' };
        }
        patch.ownerId = ownerId ? String(ownerId) : '';
    }
    if (reviewDate !== undefined) {
        const date = parseDate(reviewDate);
        if (reviewDate && !date) return { reason: 'reviewDate must be a valid date when provided.' };
        patch.reviewDate = date;
    }
    return { patch };
};

/**
 * Who is acting, from the JWT — never from the request body.
 *
 * These handlers used to take `userData` off the body, so the author recorded on a page
 * was whatever the caller typed. `req.uid` is set by the JWT middleware and cannot be
 * chosen by the caller.
 */
const callerId = (req) => String((req && req.uid) || '');

const htmlOf = (content) => String((content && content.html) || '');

/* The state a save leaves behind, when it changes what a version holds: the title or the body. */
const incomingState = (existing, update) => {
    const next = versionRules.snapshotOf({
        title: update.title !== undefined ? update.title : existing.title,
        content: update.content || existing.content,
    });
    const changed = next.hash !== versionRules.snapshotOf(existing).hash
        || (Boolean(update.content) && htmlOf(update.content) !== htmlOf(existing.content));
    return changed ? next : null;
};

/* History never holds up or fails the save that feeds it. */
const keepOutgoingVersion = (companyId, page, editorId, now, incoming) => pageVersions.keepOutgoing(companyId, page, editorId, { now, incoming })
    .catch((error) => logger.error(`ERROR keeping a page version: ${error.message}`));

const stampOf = (value) => {
    const time = value ? new Date(value).getTime() : 0;
    return Number.isNaN(time) ? 0 : time;
};

/* What an autosave is answered with: enough to move the editor's base on, never the body it just sent. */
const savedRow = (page) => ({
    _id: String(page._id),
    title: page.title,
    updatedAt: page.updatedAt,
    updatedBy: page.updatedBy,
    editedAt: page.editedAt,
    editedBy: page.editedBy,
});

/* A non-deleted (or trashed) page the caller may act on, or null. `named: false` is for what a share by
 * name does not give: anything but reading the doc and editing its title and body. */
const findPage = async (companyId, id, uid, { deletedStatusKey = 0, edit = false, named = true } = {}) => {
    const page = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.PAGES,
        data: [{ _id: new mongoose.Types.ObjectId(id), deletedStatusKey }],
    }, 'findOne');
    return (await canUsePage(companyId, page, uid, { edit, named })) ? page : null;
};

const CONTENT_TOO_LARGE = 'Page content is too large.';

/* The write of a new doc once the caller has been judged; the welcome project's seeder has no caller to judge.
 * `draftMark` is draftMarkOf(req) on the route and nothing anywhere else: no body field reaches it. */
const savePage = async (companyId, userId, { title, projectId, parentPageId, linkedTasks, contentBlocks, meta = { patch: {} }, draftMark = {} }) => {
    const blocks = contentBlocks !== undefined ? cleanBlocks(normalizeBlockMentions(contentToEditorData({ blocks: contentBlocks })), 'doc') : emptyEditorData();
    if (contentBlocks !== undefined && contentTooLarge({ blocks })) {
        return { refused: CONTENT_TOO_LARGE };
    }
    const html = cleanHtml(blocksToHtml(blocks), 'doc');
    const doc = {
        title: String(title).trim(),
        content: { html, blocks },
        rawText: htmlToRawText(html),
        createdBy: userId,
        updatedBy: userId,
        editedBy: userId,
        editedAt: new Date(),
        deletedStatusKey: 0,
        order: Date.now(),
        linkedTasks: [...new Set((linkedTasks || []).map(String))].map((x) => new mongoose.Types.ObjectId(x)),
        visibility: 'project',
        ...meta.patch,
        ...draftMark,
    };
    if (doc.isWiki) {
        if (!doc.ownerId) doc.ownerId = userId;
        if (!doc.reviewDate) doc.reviewDate = nextReviewDate();
    }
    if (projectId) {
        doc.ProjectID = new mongoose.Types.ObjectId(projectId);
    }
    if (parentPageId) {
        doc.parentPageId = new mongoose.Types.ObjectId(parentPageId);
    }
    doc.mentionsTold = pageSettle.namedIn(doc.content);
    const created = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.PAGES, data: doc }, 'save');
    emitPageChange(companyId, 'insert', created);
    pageSettle.tell(companyId, created, userId, doc.mentionsTold);
    return { created };
};

exports.savePage = savePage;

/* POST /api/v2/pages  body: { title, projectId?, parentPageId?, visibility?, linkedTasks?,
 *   contentBlocks?, isWiki?, ownerId?, reviewDate?, createdByAgent? } */
exports.createPage = async (req, res) => {
    try {
        const companyId = tenantOf(req);
        const {
            title, projectId, parentPageId, visibility, linkedTasks, contentBlocks,
            isWiki, ownerId, reviewDate,
        } = req.body || {};
        const check = validatePageInput({ companyId, title, projectId });
        if (!check.valid) {
            return res.send({ status: false, statusText: check.reason });
        }
        // A sub-page. The field and the list projection have carried it since the module
        // was written; only create never accepted it, so every page was a root page.
        if (parentPageId !== undefined && parentPageId !== null && parentPageId !== '' && !isObjectIdString(parentPageId)) {
            return res.send({ status: false, statusText: 'parentPageId must be a valid id when provided.' });
        }
        // Creating a doc from a task links it in the same write. A create-then-update pair
        // would leave an unlinked doc behind whenever the second call failed — one the task
        // it was written for cannot see.
        if (linkedTasks !== undefined && (!Array.isArray(linkedTasks) || !linkedTasks.every((x) => isObjectIdString(x)))) {
            return res.send({ status: false, statusText: 'linkedTasks must be a list of valid task ids.' });
        }
        const meta = readPageMeta({ visibility, isWiki, ownerId, reviewDate });
        if (meta.reason) {
            return res.send({ status: false, statusText: meta.reason });
        }
        const userId = callerId(req);
        const place = await canCreatePageIn(companyId, userId, projectId);
        if (!place.allowed) {
            return place.statusCode === 403
                ? fail(res, 'You do not have permission to add a doc here.', 403)
                : fail(res, 'Project not found.', 404);
        }
        if (!(await opensEveryTask(companyId, userId, linkedTasks || []))) {
            return fail(res, 'Task not found.', 404);
        }
        const ownerRefusal = meta.patch.ownerId ? await namedPeopleRefusal(companyId, projectId, [meta.patch.ownerId]) : '';
        if (ownerRefusal) return fail(res, ownerRefusal, 400);
        if (parentPageId) {
            const parent = await findPage(companyId, parentPageId, userId);
            if (!parent) {
                return fail(res, 'Page not found.', 404);
            }
            if (!(await canUsePage(companyId, parent, userId, { edit: true }))) {
                return fail(res, 'You do not have permission to add a page under this one.', 403);
            }
        }
        const saved = await savePage(companyId, userId, { title, projectId, parentPageId, linkedTasks, contentBlocks, meta, draftMark: draftMarkOf(req) });
        if (saved.refused) {
            return res.send({ status: false, statusText: saved.refused });
        }
        return res.send({ status: true, statusText: 'Page created.', data: saved.created });
    } catch (error) {
        logger.error(`ERROR in create page: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};

/* GET /api/v2/pages?projectId=&taskId=&scope= — list (no bodies).
 * projectId: that project's docs. taskId: docs linked to that task. Neither: the
 * company-wide docs, i.e. those with no ProjectID. scope=all: every doc the caller reaches;
 * scope=shared: the docs shared with the caller by name; scope=trash: the trash. */
exports.listPages = async (req, res) => {
    try {
        const companyId = tenantOf(req);
        if (!companyId) {
            return res.send({ status: false, statusText: 'companyId is required.' });
        }
        const projectId = String(req.query?.projectId || '');
        const taskId = String(req.query?.taskId || '');
        const scope = String(req.query?.scope || '');
        const filter = { deletedStatusKey: scope === 'trash' ? 1 : 0 };

        if (scope === 'trash') {
            // Trash is one flat list across the workspace.
        } else if (taskId) {
            if (!isObjectIdString(taskId)) {
                return res.send({ status: false, statusText: 'taskId must be a valid id.' });
            }
            filter.linkedTasks = new mongoose.Types.ObjectId(taskId);
        } else if (projectId) {
            if (!isObjectIdString(projectId)) {
                return res.send({ status: false, statusText: 'projectId must be a valid id.' });
            }
            filter.ProjectID = new mongoose.Types.ObjectId(projectId);
        } else if (scope === 'all') {
            // Workspace index: every page this caller is allowed to see.
        } else if (scope === 'shared') {
            Object.assign(filter, sharedWithFilter(callerId(req)));
        } else {
            // Company-wide docs only. Omitting the clause entirely returned EVERY doc in
            // the company — including every project's, private ones among them — to any
            // caller who left the parameter off, which is not what the line above promises.
            filter.ProjectID = { $in: [null, undefined] };
        }

        // A private doc belongs to its author alone, and a project's docs to those who can
        // see the project — including a task's linked docs, where they would leak by title.
        const userId = callerId(req);
        const projectIds = (await visibleProjectIds(companyId, userId)).map((id) => new mongoose.Types.ObjectId(id));
        const seated = await isCompanyMember(companyId, userId);
        // The trash restores a doc or removes it for good, which a share by name does not give.
        Object.assign(filter, pageReachFilter({ uid: userId, projectIds, companyWide: seated, named: seated && scope !== 'trash' }));

        const pages = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PAGES,
            data: [filter, LIST_FIELDS, { sort: { order: 1 } }],
        }, 'find');
        return res.send({ status: true, statusText: 'Pages fetched.', data: (pages || []).map((page) => toListRow(page, userId)) });
    } catch (error) {
        logger.error(`ERROR in list pages: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};

/* GET /api/v2/pages/:id — full page. */
exports.getPage = async (req, res) => {
    try {
        const companyId = tenantOf(req);
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.send({ status: false, statusText: 'companyId and a valid page id are required.' });
        }
        // Same answer for "not yours" as for "does not exist": otherwise the difference
        // tells a caller that a private doc with this id is there.
        const page = await findPage(companyId, id, callerId(req));
        if (!page) {
            return res.send({ status: false, statusText: 'Page not found.' });
        }
        const data = await shownTo(companyId, page, callerId(req));
        data.reviewState = reviewState(data);
        return res.send({ status: true, statusText: 'Page fetched.', data });
    } catch (error) {
        logger.error(`ERROR in get page: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};

/* PUT /api/v2/pages/:id  body: { title?, contentHtml?, contentBlocks?, visibility?, linkedTasks?,
 *   isWiki?, ownerId?, reviewDate?, baseEditedAt?, autosave?, settle? }
 * baseEditedAt is the doc's editedAt as the editor last saw it ('' for none): a title or body save from an editor
 * that is behind is refused with 409, never merged. autosave defers what a save announces (helpers/pageSettle.js);
 * settle, with nothing else, says the person stopped editing. */
exports.updatePage = async (req, res) => {
    try {
        const companyId = tenantOf(req);
        const { id } = req.params;
        const {
            title, contentHtml, contentBlocks, visibility, linkedTasks, isWiki, ownerId, reviewDate,
            baseEditedAt, autosave, settle,
        } = req.body || {};
        const meta = readPageMeta({ visibility, isWiki, ownerId, reviewDate });
        if (meta.reason) {
            return res.send({ status: false, statusText: meta.reason });
        }
        if (!companyId || !isObjectIdString(id)) {
            return res.send({ status: false, statusText: 'companyId and a valid page id are required.' });
        }
        if (title !== undefined) {
            const check = validatePageInput({ companyId, title });
            if (!check.valid) {
                return res.send({ status: false, statusText: check.reason });
            }
        }
        // Cleaned here, before anything compares or keeps this body: a version and the "nothing changed" check see
        // the body as it is stored.
        const nextContent = {};
        if (contentBlocks !== undefined) {
            nextContent.blocks = cleanBlocks(normalizeBlockMentions(contentToEditorData({ blocks: contentBlocks })), 'doc');
        }
        if (contentHtml !== undefined) {
            nextContent.html = cleanHtml(normalizeMentionHtml(String(contentHtml)), 'doc');
        }
        // Search, share pages and agents read the html, so blocks sent alone may not leave the old html beside them.
        if (nextContent.blocks && !nextContent.html) nextContent.html = cleanHtml(blocksToHtml(nextContent.blocks), 'doc');
        if ((nextContent.html || nextContent.blocks) && contentTooLarge({
            html: nextContent.html,
            blocks: nextContent.blocks,
        })) {
            return res.send({ status: false, statusText: 'Page content is too large.' });
        }

        const pageObjId = new mongoose.Types.ObjectId(id);
        const userId = callerId(req);
        const existing = await findPage(companyId, id, userId, { edit: true });
        if (!existing) {
            return res.send({ status: false, statusText: 'Page not found.' });
        }
        if (meta.patch.visibility === 'private' && !canMakePrivate(existing, userId)) {
            return fail(res, 'Only the author of a doc can make it private.', 403);
        }
        const changesProperties = Object.keys(meta.patch).length > 0 || linkedTasks !== undefined;
        if (changesProperties && !(await canUsePage(companyId, existing, userId, { edit: true, named: false }))) {
            return fail(res, 'This doc is shared with you to edit its text; its settings stay with the people who manage it.', 403);
        }
        if (meta.patch.ownerId && meta.patch.ownerId !== String(existing.ownerId || '')) {
            const ownerRefusal = await namedPeopleRefusal(companyId, existing.ProjectID, [meta.patch.ownerId]);
            if (ownerRefusal) return fail(res, ownerRefusal, 400);
        }
        const writesBody = title !== undefined || contentHtml !== undefined || contentBlocks !== undefined;
        if (writesBody && baseEditedAt !== undefined && stampOf(baseEditedAt) !== stampOf(existing.editedAt)) {
            return fail(res, 'This doc was changed after you opened it.', 409, {
                conflict: true,
                data: { editedBy: existing.editedBy, editedAt: existing.editedAt },
            });
        }
        const bodyOnly = !Object.keys(meta.patch).length && linkedTasks === undefined;
        if (!writesBody && bodyOnly && settle) {
            await pageSettle.settleNow(companyId, existing, userId);
            return res.send({ status: true, statusText: 'Page saved.', data: savedRow(existing) });
        }

        const update = { updatedBy: userId };
        if (title !== undefined) update.title = String(title).trim();
        if (contentHtml !== undefined || contentBlocks !== undefined) {
            const merged = { ...(existing.content || {}), ...nextContent };
            if (!merged.html && merged.blocks) merged.html = cleanHtml(blocksToHtml(merged.blocks), 'doc');
            if (!merged.blocks && merged.html) merged.blocks = cleanBlocks(contentToEditorData({ html: merged.html }), 'doc');
            update.content = merged;
            update.rawText = merged.html ? htmlToRawText(merged.html) : blocksToRawText(merged.blocks);
        }
        Object.assign(update, meta.patch);
        if (update.isWiki && !existing.isWiki) {
            if (!update.ownerId && !existing.ownerId) update.ownerId = userId;
            if (!update.reviewDate && !existing.reviewDate) update.reviewDate = nextReviewDate();
        }
        if (linkedTasks !== undefined) {
            if (!Array.isArray(linkedTasks) || !linkedTasks.every((x) => isObjectIdString(x))) {
                return res.send({ status: false, statusText: 'linkedTasks must be a list of valid task ids.' });
            }
            // The editor sends the whole list back, so a link the doc already holds stays whoever saves.
            const held = new Set((existing.linkedTasks || []).map((x) => String(x).toLowerCase()));
            if (!(await opensEveryTask(companyId, userId, linkedTasks.filter((x) => !held.has(String(x).toLowerCase()))))) {
                return fail(res, 'Task not found.', 404);
            }
            update.linkedTasks = [...new Set(linkedTasks.map(String))].map((x) => new mongoose.Types.ObjectId(x));
        }
        const incoming = update.title !== undefined || update.content ? incomingState(existing, update) : null;
        const deferred = Boolean(autosave) && writesBody && bodyOnly;
        if (writesBody && bodyOnly && !incoming) {
            if (!deferred) await pageSettle.settleNow(companyId, existing, userId);
            return res.send({ status: true, statusText: 'Page saved.', data: deferred ? savedRow(existing) : await shownTo(companyId, existing, userId) });
        }
        if (incoming) {
            const now = new Date();
            await keepOutgoingVersion(companyId, existing, userId, now, incoming);
            update.editedBy = userId;
            update.editedAt = now;
        }
        const told = pageSettle.toldOf(existing);
        const untold = writesBody && !deferred ? pageSettle.untoldIn({ mentionsTold: told }, update.content || existing.content) : [];
        if (untold.length || (update.content && !Array.isArray(existing.mentionsTold))) {
            update.mentionsTold = [...told, ...untold];
        }
        const updated = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PAGES,
            data: [{ _id: pageObjId }, { $set: update }, { returnDocument: 'after' }],
        }, 'findOneAndUpdate');

        if (deferred) {
            pageSettle.settleLater(companyId, id);
            return res.send({ status: true, statusText: 'Page saved.', data: savedRow(updated || existing) });
        }
        if (writesBody) pageSettle.cancel(companyId, id);
        emitPageChange(companyId, 'update', updated);
        if (untold.length) pageSettle.tell(companyId, updated || existing, userId, untold);
        return res.send({ status: true, statusText: 'Page saved.', data: await shownTo(companyId, updated, userId) });
    } catch (error) {
        logger.error(`ERROR in update page: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};

const patchPage = async (companyId, id, update) => MongoDbCrudOpration(companyId, {
    type: SCHEMA_TYPE.PAGES,
    data: [{ _id: new mongoose.Types.ObjectId(id) }, { $set: update }, { returnDocument: 'after' }],
}, 'findOneAndUpdate');

/* PUT /api/v2/pages/:id/review  body: { nextReviewDate? } — the owner (or anyone) confirms
 * the page is still right; the next review is three months out unless a date is given. */
exports.markReviewed = async (req, res) => {
    try {
        const companyId = tenantOf(req);
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.send({ status: false, statusText: 'companyId and a valid page id are required.' });
        }
        const userId = callerId(req);
        const existing = await findPage(companyId, id, userId, { edit: true, named: false });
        if (!existing) {
            return res.send({ status: false, statusText: 'Page not found.' });
        }
        const requested = req.body && req.body.nextReviewDate;
        const next = requested ? parseDate(requested) : nextReviewDate();
        if (!next) {
            return res.send({ status: false, statusText: 'nextReviewDate must be a valid date when provided.' });
        }
        const now = new Date();
        const updated = await patchPage(companyId, id, {
            isWiki: true,
            reviewedAt: now,
            reviewedBy: userId,
            reviewDate: next,
            ownerId: existing.ownerId || userId,
            updatedBy: userId,
        });
        const data = hideShares(plain(updated), userId);
        data.reviewState = reviewState(data, now);
        emitPageChange(companyId, 'update', data);
        return res.send({ status: true, statusText: 'Page marked as reviewed.', data });
    } catch (error) {
        logger.error(`ERROR in mark page reviewed: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};

/* PUT /api/v2/pages/:id/approve — a person signs off an agent-drafted page. */
exports.approvePage = async (req, res) => {
    try {
        const companyId = tenantOf(req);
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.send({ status: false, statusText: 'companyId and a valid page id are required.' });
        }
        const userId = callerId(req);
        const existing = await findPage(companyId, id, userId, { edit: true, named: false });
        if (!existing) {
            return res.send({ status: false, statusText: 'Page not found.' });
        }
        if (!existing.createdByAgent) {
            return res.send({ status: false, statusText: 'Only agent-drafted pages need approval.' });
        }
        const updated = await patchPage(companyId, id, { agentStatus: 'approved', approvedBy: userId, updatedBy: userId });
        emitPageChange(companyId, 'update', updated);
        return res.send({ status: true, statusText: 'Page approved.', data: hideShares(plain(updated), userId) });
    } catch (error) {
        logger.error(`ERROR in approve page: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};

/* PUT /api/v2/pages/:id/restore — back out of the trash. Only the page itself: a child
 * restored under a still-deleted parent is re-rooted by the tree, so nothing is lost. */
exports.restorePage = async (req, res) => {
    try {
        const companyId = tenantOf(req);
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.send({ status: false, statusText: 'companyId and a valid page id are required.' });
        }
        const userId = callerId(req);
        const existing = await findPage(companyId, id, userId, { deletedStatusKey: 1, edit: true, named: false });
        if (!existing) {
            return res.send({ status: false, statusText: 'Page not found in trash.' });
        }
        const updated = await patchPage(companyId, id, { deletedStatusKey: 0, updatedBy: userId });
        emitPageChange(companyId, 'insert', updated);
        return res.send({ status: true, statusText: 'Page restored.', data: hideShares(plain(updated), userId) });
    } catch (error) {
        logger.error(`ERROR in restore page: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};

/* DELETE /api/v2/pages/:id — soft delete, together with everything nested under it
 * that the caller can see. A private doc goes only by its author or an owner/admin;
 * any other doc needs edit rights on its project. */
exports.deletePage = async (req, res) => {
    try {
        const companyId = tenantOf(req);
        const { id } = req.params;
        if (!companyId || !isObjectIdString(id)) {
            return res.send({ status: false, statusText: 'companyId and a valid page id are required.' });
        }
        const userId = callerId(req);
        const page = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PAGES,
            data: [{ _id: new mongoose.Types.ObjectId(id), deletedStatusKey: 0 }],
        }, 'findOne');
        if (!page) {
            return fail(res, 'Page not found.', 404);
        }
        if (await readsDocsOnly(companyId, userId)) {
            return (await canUsePage(companyId, page, userId))
                ? fail(res, 'You do not have permission to delete this page.', 403)
                : fail(res, 'Page not found.', 404);
        }
        if (String(page.visibility || '') === 'private') {
            if (String(page.createdBy || '') !== userId && !(await isCompanyAdmin(companyId, userId))) {
                return fail(res, 'Page not found.', 404);
            }
        } else if (page.ProjectID) {
            const access = await projectAccess(companyId, userId, page.ProjectID);
            if (!access.canEdit) {
                return access.visible
                    ? fail(res, 'You do not have permission to delete this page.', 403)
                    : fail(res, 'Page not found.', 404);
            }
        } else if (!(await isCompanyMember(companyId, userId))) {
            return fail(res, 'Page not found.', 404);
        }

        // The subtree goes too, or its children would point at a page that no longer
        // exists. A child the caller cannot see stays, and so does everything under it.
        const [all, visibleIds] = await Promise.all([
            MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.PAGES,
                data: [{ deletedStatusKey: 0, parentPageId: { $exists: true } }, '_id parentPageId visibility createdBy ProjectID'],
            }, 'find').catch(() => []),
            visibleProjectIds(companyId, userId),
        ]);
        const visibleProjects = new Set(visibleIds);
        const childrenOf = new Map();
        (all || []).forEach((p) => {
            const parent = p.parentPageId ? String(p.parentPageId) : '';
            if (!parent) return;
            if (!pageReachedBy(p, { uid: userId, inProject: (projectId) => visibleProjects.has(String(projectId)), named: false })) return;
            if (!childrenOf.has(parent)) childrenOf.set(parent, []);
            childrenOf.get(parent).push(String(p._id));
        });

        const doomed = [];
        const queue = [String(id)];
        // Guards against a page that is somehow its own ancestor.
        const seen = new Set();
        while (queue.length) {
            const next = queue.shift();
            if (seen.has(next)) continue;
            seen.add(next);
            doomed.push(new mongoose.Types.ObjectId(next));
            (childrenOf.get(next) || []).forEach((child) => queue.push(child));
        }

        await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PAGES,
            data: [{ _id: { $in: doomed } }, { $set: { deletedStatusKey: 1 } }],
        }, 'updateMany');
        emitPageChange(companyId, 'update', { _id: id, deletedStatusKey: 1, deleted: doomed.length, ids: doomed.map(String) });
        return res.send({ status: true, statusText: 'Page deleted.', data: { deleted: doomed.length } });
    } catch (error) {
        logger.error(`ERROR in delete page: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};

/* POST /api/v2/pages/:id/images  multipart: file — an image for the doc, stored in the company's
 * bucket under the doc; the reply's key goes into the image block and is signed for each reader. */
exports.uploadImage = async (req, res) => {
    let file = null;
    try {
        const companyId = tenantOf(req);
        const { id } = req.params;
        if (!isObjectIdString(id)) {
            return fail(res, 'A valid page id is required.', 400);
        }
        if (!(await findPage(companyId, id, callerId(req), { edit: true }))) {
            return fail(res, 'Page not found.', 404);
        }
        file = await receiveImage(req, res);
        if (!file) {
            return fail(res, 'Choose an image to upload.', 400);
        }
        const key = await storePageImage({ companyId, pageId: id, file });
        file = null;
        return res.send({ status: true, statusText: 'Image uploaded.', data: { key } });
    } catch (error) {
        if (file) unlinkQuietly(file.path);
        if (error instanceof PageImageError) return fail(res, error.message, error.statusCode);
        logger.error(`ERROR in page image upload: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};

exports.aiStatus = (req, res) => {
    res.send({
        status: true,
        data: { configured: isAiConfigured() },
    });
};

/* POST /api/v2/pages/ai  body: { action, title?, instruction?, currentText?, pageId? } */
exports.composeWithAi = async (req, res) => {
    try {
        const companyId = tenantOf(req);
        if (!companyId) {
            return res.send({ status: false, statusText: 'companyId is required.' });
        }
        const { action, title, instruction, currentText, pageId } = req.body || {};
        let bodyText = String(currentText || '');
        let pageTitle = String(title || '');

        if (pageId) {
            const page = isObjectIdString(pageId) ? await findPage(companyId, pageId, callerId(req)) : null;
            if (!page) return res.send({ status: false, statusText: 'Page not found.' });
            if (!pageTitle) pageTitle = page.title || '';
            if (!bodyText) {
                bodyText = page.rawText || htmlToRawText((page.content && page.content.html) || '')
                    || blocksToRawText(contentToEditorData(page.content));
            }
        }

        const result = await composePage({
            companyId,
            userId: callerId(req),
            action,
            title: pageTitle,
            instruction,
            currentText: bodyText,
        });
        if (!result.status) {
            return res.send({
                status: false,
                statusText: result.reason || 'Could not compose page content.',
                isNotAi: Boolean(result.isNotAi),
            });
        }
        return res.send({ status: true, statusText: 'Composed.', data: result.data });
    } catch (error) {
        logger.error(`ERROR in page AI compose: ${error.message}`);
        return fail(res, error.message, error.statusCode);
    }
};
