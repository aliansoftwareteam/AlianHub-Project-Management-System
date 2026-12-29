const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

/* The live backlog lists of a project: none when it never opened its backlog, or archived it. */
const backlogsIn = (companyId, projectId) => (OBJECT_ID.test(String(projectId || ''))
    ? MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.SPRINTS,
        data: [{
            projectId: new mongoose.Types.ObjectId(String(projectId)),
            isBacklog: true,
            deletedStatusKey: { $in: [0, null] },
        }, '_id name folderId tasks'],
    }, 'find').catch(() => [])
    : Promise.resolve([]));

module.exports = { backlogsIn };
