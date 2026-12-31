const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { ROLE_GUEST, ROLE_MEMBER } = require('../../Config/roleTypes');

const DOCS_BY_DEFAULT = { [ROLE_GUEST]: false, [ROLE_MEMBER]: true };

/* The Docs row of Security & Permissions as a new workspace stores it: members write and guests read. `roles` maps a
 * role key to its permission, and a role left out is unset. With `projectId` it is that project's own row. */
const seedDocsRule = (db, roles = DOCS_BY_DEFAULT, { projectId } = {}) => {
    const type = projectId ? SCHEMA_TYPE.PROJECT_RULES : SCHEMA_TYPE.RULES;
    const own = projectId ? { projectId } : {};
    const parent = db.seed(type, { key: 'project', name: 'Project', isParent: true, roles: [], ...own });
    return db.seed(type, {
        key: 'project_docs',
        name: 'Docs',
        isParent: false,
        parentId: String(parent._id),
        roles: Object.entries(roles).map(([key, permission]) => ({ key: Number(key), permission })),
        ...own,
    });
};

module.exports = { seedDocsRule };
