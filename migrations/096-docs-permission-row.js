const { ROLE_GUEST, ROLE_OWNER, ROLE_ADMIN } = require('../Config/roleTypes');

/* Adds Projects > Docs to every company's Security & Permissions, and to every project that holds rules of its own,
 * so who writes docs follows the row instead of a rule fixed in the code. Nobody's access changes: Member and every
 * custom role write, guests read. A choice already stored is left as it is.
 *
 * The catalogue repair rewrites the rules collection, which is safe only before the server listens, as here. */

const ID = '096-docs-permission-row';
const DOCS = 'project_docs';
const SECTION = 'project';
const LEAN = { lean: true };

const isSet = (role) => Boolean(role) && role.permission !== null && role.permission !== undefined;

async function customRoles(ctx, companyId) {
    const doc = await ctx.company(companyId, { type: ctx.SCHEMA_TYPE.SETTINGS, data: [{ name: ctx.settingsCollectionDocs.ROLES }] }, 'findOne');
    return (Array.isArray(doc && doc.settings) ? doc.settings : [])
        .map((role) => role && role.key)
        .filter((key) => typeof key === 'number' && ![ROLE_GUEST, ROLE_OWNER, ROLE_ADMIN].includes(key));
}

/* The company's Docs row once every custom role holds a value on it. */
async function companyRow(ctx, companyId) {
    const type = ctx.SCHEMA_TYPE.RULES;
    const [row] = await ctx.company(companyId, { type, data: [{ key: DOCS, projectId: { $exists: false } }, {}, LEAN] }, 'find');
    const held = (row.roles || []).filter(isSet);
    const granted = (await customRoles(ctx, companyId)).filter((key) => !held.some((role) => role.key === key));
    const roles = [...held, ...granted.map((key) => ({ key, permission: true }))];
    if (granted.length) await ctx.company(companyId, { type, data: [{ _id: row._id }, { $set: { roles } }] }, 'updateOne');
    return { ...row, roles };
}

/* A project holds its own rules from the day they were first opened, so each set is given the row it lacks. */
async function addToProjects(ctx, companyId, { name, dependency, desc, priorityIndex, roles }) {
    const type = ctx.SCHEMA_TYPE.PROJECT_RULES;
    const rows = await ctx.company(companyId, { type, data: [{ key: { $in: [SECTION, DOCS] } }, {}, LEAN] }, 'find') || [];
    const have = new Set(rows.filter((row) => row.key === DOCS).map((row) => String(row.projectId)));
    const missing = rows.filter((row) => row.key === SECTION && row.isParent && !have.has(String(row.projectId)));
    if (missing.length) {
        await ctx.company(companyId, {
            type,
            data: [missing.map((section) => ({ name, key: DOCS, dependency, desc, priorityIndex, isParent: false, parentId: String(section._id), projectId: section.projectId, roles }))],
        }, 'insertMany');
    }
    return missing.map((section) => String(section.projectId));
}

const forget = (companyId, projectIds) => {
    const { removeCache } = require('../utils/commonFunctions');
    removeCache(`rules:${companyId}`);
    projectIds.forEach((projectId) => removeCache(`projectRules:${projectId}`, true));
};

async function upCompany(ctx, companyId) {
    const { repairCompanyRules } = require('../Modules/settings/securityPermissions/reconcileRules');
    const repair = await repairCompanyRules(companyId);
    if (repair.skipped) return { projects: 0, skipped: repair.skipped };
    const projectIds = await addToProjects(ctx, companyId, await companyRow(ctx, companyId));
    forget(companyId, projectIds);
    return { projects: projectIds.length };
}

async function downCompany(ctx, companyId) {
    const type = ctx.SCHEMA_TYPE.PROJECT_RULES;
    const rows = await ctx.company(companyId, { type, data: [{ key: DOCS }, { projectId: 1 }, LEAN] }, 'find') || [];
    await ctx.company(companyId, { type, data: [{ key: DOCS }] }, 'deleteMany');
    await ctx.company(companyId, { type: ctx.SCHEMA_TYPE.RULES, data: [{ key: DOCS }] }, 'deleteMany');
    forget(companyId, rows.map((row) => String(row.projectId)));
    return { projects: rows.length };
}

const forEveryCompany = (run, label) => (ctx) => ctx.forEachCompany(async (companyId) => {
    const counts = await run(ctx, companyId);
    ctx.logger.info(`[migrations] ${label} ${companyId}: ${JSON.stringify(counts)}`);
    return counts;
});

module.exports = {
    id: ID,
    scope: 'company',
    up: forEveryCompany(upCompany, ID),
    down: forEveryCompany(downCompany, `${ID} down`),
};
