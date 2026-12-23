const { SCHEMA_TYPE } = require("../../../Config/schemaType");
const { MongoDbCrudOpration,validateObjectId } = require("../../../utils/mongo-handler/mongoQueries");
const {removeCache} = require('../../../utils/commonFunctions');
const { resolveProjectSkills } = require('../../settings/ProjectSkills/helper');
const { PROJECT_SOURCES, normaliseSource, sourceOrDefault, cleanProposalId, numericProposalId, validateProposalId } = require('../helpers/projectSourceRules');
const { TRASHED, quotaStatus, syncProjectQuota, privacyChange, syncProjectType } = require('../helpers/projectQuota');
const logger = require('../../../Config/loggerConfig');
const knowledgeEvents = require('../../Knowledge/ingest/events');
const { recordProjectChanges } = require('../helpers/projectHistory');
const { touchesLifecycle, planLifecycle, readLifecycle, applyMove } = require('../helpers/projectLifecycle');
const { checkWorkingDays } = require('../../Company/helpers/workingDays');
const socketEmitter = require('../../../event/socketEventEmitter');
const { holdProjectDescription, ProjectDescriptionRefused } = require('../helpers/projectDescription');
const { RichTextLimitError } = require('../../Tasks/helpers/cleanRichText');

exports.updateProjectInternal = async (companyId, projectId, updateObject, key, arrayFilters) => {
    holdProjectDescription(updateObject, key);
    // Trashing and restoring a project are the only writes that change what a company
    // owns, and every client reaches them through here. A counter failure must not block
    // the delete: a stuck count is recoverable, a project nobody can remove is not.
    const nextStatus = quotaStatus(updateObject, key);
    if (nextStatus !== null && companyId && validateObjectId(projectId)) {
        const crossed = await syncProjectQuota(companyId, projectId, nextStatus).catch((error) => {
            logger.error(`syncProjectQuota ${projectId}: ${error && error.message ? error.message : error}`);
            return null;
        });
        if (crossed) {
            if (nextStatus === TRASHED) knowledgeEvents.publishProjectTrashed(companyId, projectId);
            else knowledgeEvents.publishProjectRestored(companyId, projectId);
        }
    }
    const nextPrivacy = privacyChange(updateObject, key);
    if (nextPrivacy !== null && companyId && validateObjectId(projectId)) {
        await syncProjectType(companyId, projectId, nextPrivacy).catch((error) => {
            logger.error(`syncProjectType ${projectId}: ${error && error.message ? error.message : error}`);
        });
    }

    return new Promise((resolve, reject) => {
        if (!(updateObject && Object.keys(updateObject).length)) {
            reject("Update Object is Required");
        }
    
        if (!validateObjectId(projectId)) {
            reject("Invalid project ID");
        }
        if(!companyId){
            reject("Invalid company ID");
        }
    
        let data;
        if (key) {
            if (key == '$addToSet') {
                let setsArray = [];
                Object.keys(updateObject).forEach((ele) => {
                    let fieldName = ele;
                    let fieldValue = updateObject[ele];
                    setsArray.push({
                        $set: {
                            [fieldName]: {
                                $cond: {
                                    if: { $isArray: `$${fieldName}` },
                                    then: { $concatArrays: [`$${fieldName}`, [{ $literal: fieldValue }]] },
                                    else: [{ $literal: fieldValue }]
                                }
                            }
                        }
                    })
                    setsArray.push({
                        $set: {
                            [fieldName]: { $setUnion: [`$${fieldName}`] }
                        }
                    })
                })
                data = [
                    { _id: projectId },
                    setsArray,
                    { updatePipeline: true },
                ];
            } else {
                data =  [
                    { _id: projectId },
                    {
                        [key]: updateObject
                    },
                ]
            }
        } else {
            key = '$set'
            data =  [
                { _id: projectId },
                {
                    [key]: updateObject
                },
            ]
        }
    
    
        if (arrayFilters?.length) {
            if (data[2]) data[2].arrayFilters = arrayFilters;
            else data.push({ arrayFilters });
        }
    
        let mongoObj = {
            type: SCHEMA_TYPE.PROJECTS,
            data: data
        }
        const saved = MongoDbCrudOpration(companyId, mongoObj, 'findOneAndUpdate');
        if (knowledgeEvents.guideTouched(updateObject)) Promise.resolve(saved).then(() => knowledgeEvents.publishGuideSaved(companyId, projectId), () => null);

        if (!saved) {
            reject("Project not updated");
        }
        return resolve(Promise.resolve(saved).then(async (project) => {
            await removeCache('UserProjectData:', true);
            return project;
        }));
    })
};

/**
 * Normalise `source` / `proposalId` in place and enforce the Upwork rule against
 * the project's *resulting* state, not just what this request carries — clearing
 * the proposal id on an Upwork project has to fail the same way as switching to
 * Upwork without one. Costs one read, and only when either field is touched.
 */
const guardSourceUpdate = async (companyId, projectId, updateObject, touchesSource, touchesProposalId) => {
    if (touchesSource) {
        const source = normaliseSource(updateObject.source);
        if (!source) return { error: "Source must be one of: " + PROJECT_SOURCES.join(', ') };
        updateObject.source = source;
    }
    if (touchesProposalId) {
        updateObject.proposalId = cleanProposalId(updateObject.proposalId);
        updateObject.proposalIdNumeric = numericProposalId(updateObject.proposalId);
    }

    // Whichever field this request doesn't carry has to come from the document.
    let stored = null;
    if (!touchesSource || !touchesProposalId) {
        stored = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PROJECTS,
            data: [{ _id: projectId }, { source: 1, proposalId: 1 }]
        }, 'findOne');
    }

    const effectiveSource = touchesSource ? updateObject.source : sourceOrDefault(stored && stored.source);
    if (effectiveSource !== 'upwork') return {};

    const effectiveProposalId = touchesProposalId
        ? updateObject.proposalId
        : cleanProposalId(stored && stored.proposalId);

    const check = validateProposalId('upwork', effectiveProposalId);
    return check.valid ? {} : { error: "A proposal id is required for Upwork projects" };
};

/* The override is written whole: a list replaces it and null hands the project back to the company's week. */
const guardWorkingDays = (updateObject, key) => {
    const paths = Object.keys(updateObject).filter((path) => path.split('.')[0] === 'workingDays');
    if (!paths.length) return {};
    if (paths.some((path) => path !== 'workingDays') || (key && key !== '$set')) {
        return { error: 'Working days must be sent as a full list, or left empty to use the company\'s.' };
    }
    if (updateObject.workingDays === null) return { touched: true };
    const week = checkWorkingDays(updateObject.workingDays);
    if (!week.ok) return { error: week.error };
    updateObject.workingDays = week.days;
    return { touched: true };
};

const plain = (document) => (document && typeof document.toObject === 'function' ? document.toObject() : document);

/* The write answers the project as it was. A plain set says what it holds now; any other operator names the fields it touched. */
const savedChange = (project, updateObject, key) => {
    if (!key || key === '$set') return { data: { ...plain(project), ...updateObject }, updatedFields: updateObject };
    return { data: plain(project), updatedFields: Object.fromEntries(Object.keys(updateObject).map((field) => [field, key])) };
};

exports.updateProject = async (req, res) => {
    try {
        const { id: projectId } = req.params;
        const { updateObject, key, arrayFilters } = req.body;
        const companyId = req.headers['companyid'];
        if (!(updateObject && Object?.keys(updateObject)?.length)) {
            return res.status(400).json({message: 'Update Object is Required'});
        }
        if (!validateObjectId(projectId)) {
            return res.status(400).json({ message: "Invalid project ID" });
        }
        if(!companyId){
            return res.status(400).json({ message: "CompanyId is Required" });
        }
        // Single write path for every client, so `skills` is validated here.
        // $addToSet/$push send a bare value that would land as a nested array
        // and break the reporting join — reject rather than coerce.
        const touchesSource = Object.prototype.hasOwnProperty.call(updateObject, 'source');
        const touchesProposalId = Object.prototype.hasOwnProperty.call(updateObject, 'proposalId');
        if (touchesSource || touchesProposalId) {
            const guard = await guardSourceUpdate(companyId, projectId, updateObject, touchesSource, touchesProposalId);
            if (guard.error) return res.status(400).json({ message: guard.error });
        }
        if (Object.prototype.hasOwnProperty.call(updateObject, 'skills')) {
            if (key && key !== '$set') {
                return res.status(400).json({ message: "Skills must be sent as a full array with $set" });
            }
            updateObject.skills = await resolveProjectSkills(companyId, updateObject.skills);
        }
        const week = guardWorkingDays(updateObject, key);
        if (week.error) return res.status(400).json({ status: false, statusText: week.error, message: week.error });
        const lifecycle = touchesLifecycle(updateObject, key) ? planLifecycle((await readLifecycle(companyId, projectId)) || {}, updateObject) : null;
        const written = lifecycle ? { ...updateObject, ...lifecycle.stamp } : updateObject;
        exports.updateProjectInternal(companyId, projectId, written, key, arrayFilters).then(async (project) => {
            if (project && lifecycle) {
                await applyMove(companyId, projectId, lifecycle.move)
                    .catch((error) => logger.error(`project task cascade failed for ${projectId}: ${(error && error.message) || error}`));
            }
            if (project) socketEmitter.emit('update', { type: 'update', companyId: String(companyId), ...savedChange(project, written, key), module: 'project' });
            recordProjectChanges({ companyId, projectId, actorId: req.uid, previous: project, updateObject: written, key, arrayFilters, timeZone: req.body.timeZone })
                .catch((error) => logger.error(`project history after update failed: ${(error && error.message) || error}`));
            return res.status(200).json(project);
        }).catch((error) => {
            if (error instanceof ProjectDescriptionRefused || error instanceof RichTextLimitError) {
                return res.status(error.statusCode).json({ status: false, statusText: error.message, message: error.message });
            }
            return res.status(500).json({ message: "An error occurred while fetching the project",error:error });
        })
    } catch (error) {
        return res.status(500).json({ message: "An error occurred while fetching the project",error:error });
    }
};