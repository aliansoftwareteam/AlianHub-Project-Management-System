const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const { deriveState, STATE_CLOSED } = require('../scrumRules');

const sprintState = (companyId, sprintId) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.SPRINTS, data: [{ _id: new mongoose.Types.ObjectId(String(sprintId)) }, 'isScrum state endDate'] }, 'findOne');
const isCompleted = (sprint) => Boolean(sprint) && deriveState(sprint) === STATE_CLOSED;

module.exports = { sprintState, isCompleted };
