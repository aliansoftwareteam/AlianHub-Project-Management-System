const { pageVisibleTo, shareFor } = require('./pageRules');
const { projectAccess, isCompanyMember, isCompanyAdmin } = require('../../../Config/contentAccess');
const { evaluatePermission } = require('../../../Config/permissionGuard');
const { isWritable } = require('../../../Config/rulePermissions');
const logger = require('../../../Config/loggerConfig');

const DOCS_PERMISSION = 'project.project_docs';

/* Whether the person's role only reads docs in this project, or outside every project when none is given: they
 * change a doc only when it is shared with them by name as an editor, and create, delete or publish none. It is
 * asked whatever PERMISSION_ENFORCEMENT_MODE says, because the fixed guest rule it replaced always was. Rules that
 * cannot be read count as Read. */
const readsDocsOnly = async (companyId, uid, projectId) => {
    try {
        return !isWritable(await evaluatePermission(String(companyId || ''), String(uid || ''), DOCS_PERMISSION, { projectId }));
    } catch (error) {
        logger.error(`readsDocsOnly ${companyId}: ${error.message || error}`);
        return true;
    }
};

const throughProject = async (companyId, page, uid, edit) => {
    if (!pageVisibleTo(page, uid)) return false;
    if (edit && (await readsDocsOnly(companyId, uid, page.ProjectID))) return false;
    if (!page.ProjectID) return isCompanyMember(companyId, uid);
    const access = await projectAccess(companyId, uid, page.ProjectID);
    return edit ? access.canEdit : access.visible;
};

/* A doc is readable when the private-doc rule allows it and its project is visible; changing it also
 * needs edit rights on that project. A doc with no project is the company's. A doc shared with a person
 * by name is theirs to read, and to change as an editor, while they hold a seat: the seat is read on
 * every call, never kept with the share. `named: false` asks what the person reaches without it. */
const canUsePage = async (companyId, page, uid, { edit = false, named = true } = {}) => {
    if (!page) return false;
    if (await throughProject(companyId, page, uid, edit)) return true;
    if (!named) return false;
    const share = shareFor(page, uid);
    if (!share || (edit && share.role !== 'editor')) return false;
    return isCompanyMember(companyId, uid);
};

/* Whether the person may start a doc in this project, or outside every project when none is given:
 * { allowed, statusCode }, 404 where the project is not theirs to see. */
const canCreatePageIn = async (companyId, uid, projectId) => {
    const access = projectId ? await projectAccess(companyId, uid, projectId) : { visible: true, canEdit: true };
    if (!access.visible) return { allowed: false, statusCode: 404 };
    if (!access.canEdit || (await readsDocsOnly(companyId, uid, projectId))) return { allowed: false, statusCode: 403 };
    return { allowed: true, statusCode: 200 };
};

/* The author, an owner or an admin, and only over a doc they reach without being named on it, so a
 * private doc stays its author's to share. */
const canManageShares = async (companyId, page, uid) => {
    if (!(await canUsePage(companyId, page, uid, { named: false })) || (await readsDocsOnly(companyId, uid, page.ProjectID))) return false;
    return String(page.createdBy || '') === String(uid || '') || isCompanyAdmin(companyId, uid);
};

module.exports = { readsDocsOnly, canUsePage, canCreatePageIn, canManageShares };
