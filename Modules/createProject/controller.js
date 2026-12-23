const { dbCollections,settingsCollectionDocs } = require("../../Config/collections");
const logger = require("../../Config/loggerConfig");
const { SCHEMA_TYPE } = require("../../Config/schemaType");
const { MongoDbCrudOpration } = require("../../utils/mongo-handler/mongoQueries");
const mongoose = require("mongoose");
const axios = require('axios');
const { addSprintFun } = require("../Sprints/controller")
const config = require("../../Config/config");
const { getCachedGlobalTemplateData } = require("../../utils/enterpriseHelper");
const { removeCache } = require('../../utils/commonFunctions');
const { templateTaskTypeStatusShape } = require('../../utils/templateTaskTypeStatusShape');
const { announceProject } = require('../Project/helpers/projectEvents');
const { tenantOf } = require("../../Config/tenant");
const { fieldKeptFromNewProject, withoutStartingFields } = require("../../Config/projectAccess");
const { updateCompanyFun } = require("../Company/controller/updateCompany");
const projectTemplate = require("../../utils/projectTemplates.json");
const { pickKnownApps } = require("./apps");
const { withViewIds } = require("./viewEntries");
const blankTemplate = require("./blankTemplate");
const { focusForTemplate, normaliseFocus, sampleTaskNamesFor, SAMPLE_TASK_COUNT } = require("./sampleTasks");

const pickGlobalTemplate = (templateId) => {
    if (String(templateId) === blankTemplate._id) return blankTemplate;
    return projectTemplate.find((tpl) => String(tpl._id) === String(templateId)) || projectTemplate[0];
};

const { seedSampleTasks, sampleTasksForTemplate } = require("../../utils/sampleTasks");

// A project created from a template arrives with columns but nothing in them, which teaches a
// first-time user nothing. Runs after the sprint exists because a task needs a sprintId, and never
// throws: sample content is not worth failing a project creation over.
function seedTemplateSamples (project, createObject, sprintRes) {
    try {
        // The demo project composes its own list from the team's answer during setup, so it hands
        // the rows over directly rather than being looked up by template name.
        // "Include the sample tasks" is a real choice: an explicit false means none, even
        // for a built-in template. Only an absent flag falls back to the template's own set.
        if (createObject && createObject.includeSampleTasks === false) return;

        let rows = (createObject && Array.isArray(createObject.sampleTaskRows) && createObject.sampleTaskRows.length)
            ? createObject.sampleTaskRows
            : null;

        if (!rows) {
            const name = (createObject && createObject.TemplateName) || (project && project.TemplateName);
            // Matched against the BUILT-IN templates only. A company can save its own template under
            // any name, and one that happened to be called "Support" should not inherit our examples.
            const isBuiltIn = !!name && Object.values(projectTemplate)
                .some((t) => t && String(t.TemplateName).trim() === String(name).trim());
            rows = isBuiltIn ? sampleTasksForTemplate(name) : null;
        }
        // The whole sprint document, not just its id: a real task stores the sprint inline in
        // sprintArray, and the owner id in Task_Leader.
        const sprint = sprintRes && sprintRes.data;
        if (!rows || !sprint || !sprint._id) return;
        const ownerId = (createObject && createObject.projectCreatedBy) || (project && project.projectCreatedBy);
        return seedSampleTasks(project, sprint, rows, ownerId);
    } catch (error) {
        logger.error(`seedTemplateSamples: ${error.message}`);
    }
}
const { resolveProjectSkills } = require("../settings/ProjectSkills/helper");
const { normaliseSource, cleanProposalId, numericProposalId, validateProposalId } = require("../Project/helpers/projectSourceRules");
const { stepProjectCount } = require("../Project/helpers/projectQuota");
const { recordProjectCreated } = require("../Project/helpers/projectHistory");
const { announceFields } = require("../CustomField/helpers/fieldProjects");
const { defaultCurrencyOf, hasCurrency } = require("../Company/helpers/companyCurrency");

exports.checkProjectPlan = (req) => {
    return new Promise(async(resolve,reject) => {
        try {
            const companyId = req.body.CompanyId; // tenant-scoping: internal payload; createProjectFun and the AI project generator pass the verified session tenant
            let projectIncObj = {
                type: SCHEMA_TYPE.COMPANIES,
                data: [
                    { _id : new mongoose.Types.ObjectId(companyId)},
                    { $inc: {'projectCount.projectCount': 1} },
                    {
                        returnDocument : 'after'
                    }
                ]
            }
            if(req.body.isPrivateSpace === true){
                projectIncObj.data[1].$inc = {...projectIncObj.data[1].$inc,'projectCount.privateCount': 1 }
            }else{
                projectIncObj.data[1].$inc = {...projectIncObj.data[1].$inc,'projectCount.publicCount': 1 }
            }

            const companyData = await updateCompanyFun(SCHEMA_TYPE.GOLBAL,projectIncObj,"findOneAndUpdate",companyId,true)
            .then((respone) => respone)
            .catch((error) => {
                reject({status : false,error:error,countRollBack:false});
                return null;
            });

            if(companyData === null) return;

            // Plan/payment limits were removed — project creation is gated only
            // by the project.project_create permission (route guard + MCP client),
            // not by any project-count cap. Always pass the plan check.
            resolve({ status: true });
        } catch (error) {
            reject({status : false,error:error});
        }
    })
}

const refusedFields = (reason) => (reason && reason.name === 'ValidationError' && reason.errors ? Object.keys(reason.errors) : []);

const failureReason = (outcome) => {
    const reason = outcome && outcome.statusText !== undefined ? outcome.statusText : outcome;
    const missing = refusedFields(reason);
    if (missing.length) return `The project was not created: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing.`;
    if (reason && reason.message) return reason.message;
    return typeof reason === 'string' ? reason : JSON.stringify(reason);
};

const namesOtherCompany = (body, companyId) => [body.CompanyId, body.companyId]
    .some((value) => value !== undefined && value !== null && value !== '' && String(value) !== companyId);

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

// The HTTP entry pins the tenant and the creator here, not inside createProject: PersonalList, the
// setup demo project and the demo seeder call createProject in-process with a body they built themselves.
exports.createProjectFun = async(req, res) => {
    let companyId;
    try {
        companyId = tenantOf(req);
    } catch (error) {
        return res.status(error.statusCode || 403).send({ status: false, statusText: error.message, message: error.message });
    }
    const body = req.body || {};
    if (namesOtherCompany(body, companyId)) {
        return res.status(403).send({ status: false, statusText: 'You do not have access to this company', message: 'Forbidden' });
    }
    const creator = String(req.uid || '');
    if (!OBJECT_ID.test(creator)) {
        return res.status(401).send({ status: false, statusText: 'A signed-in user is required.', message: 'A signed-in user is required.' });
    }
    const keptField = fieldKeptFromNewProject(body);
    if (keptField) {
        const refusal = `${keptField} cannot be set here.`;
        return res.status(400).send({ status: false, statusText: refusal, message: refusal });
    }
    req.body = { ...withoutStartingFields(body), CompanyId: companyId, projectCreatedBy: creator };
    const { isPrivateSpace } = req.body;
    try {
        exports.checkProjectPlan(req).then((data) => {
            if(data.status) {
                exports.createProject(req).then(async (cData) => {
                    await removeCache("UserProjectData:", true);
                    res.send(cData);
                    if (cData && cData.status === true && cData.data) {
                        announceProject(companyId, 'insert', cData.data);
                        recordProjectCreated({ companyId, project: cData.data, actorId: creator })
                            .catch((error) => logger.error(`project created history failed: ${(error && error.message) || error}`));
                    }
                })
                .catch((error) => {
                    exports.removeProjectCount(companyId, isPrivateSpace);
                    res.send({status:false, statusText: failureReason(error)});
                });
            } else {
                // checkProjectPlan has already incremented the count, so a failed check rolls it back too.
                exports.removeProjectCount(companyId, isPrivateSpace);
                res.status(400).send({
                    status: false,
                    statusText: (data && data.statusText) || 'Project plan check did not pass.',
                });
            }
        }).catch((error) => {
            if(error?.countRollBack === false && error.countRollBack !== undefined){
                res.send({status:false, statusText: error});
            }
            else{
                exports.removeProjectCount(companyId, isPrivateSpace);
                res.send({status:false, statusText: error});
            }
        })
    } catch (error) {
        logger.error(`createProjectFun error: ${error && error.message ? error.message : error}`);
        res.status(400).send({
            status: false,
            statusText: error && error.message ? error.message : error,
        });
    }
};

exports.createProject = async (req) => {
    return new Promise((resolve,reject) => {
        try{
            if(!req.body && !Object.keys(req.body)?.length){
                reject({status: false, statusText: 'req body is requried'});
                return;
            }
            const companyId = req.body.CompanyId; // tenant-scoping: internal payload; createProjectFun pins CompanyId to the session tenant and other callers build it from trusted data
            if(!companyId){
                reject({status: false, statusText: 'company Id is requried'});    
                return;
            }
            if(!req.body.ProjectName){
                reject({status: false, statusText: 'project name is requried'});
                return;
            }
            if(!req.body.ProjectCode){
                reject({status: false, statusText: 'project key is requried'});
                return;
            }
            const source = normaliseSource(req.body.source);
            if(!source){
                reject({status: false, statusText: 'project source is requried'});
                return;
            }
            req.body.source = source;
            req.body.proposalId = cleanProposalId(req.body.proposalId);
            req.body.proposalIdNumeric = numericProposalId(req.body.proposalId);
            const proposalCheck = validateProposalId(source, req.body.proposalId);
            if(!proposalCheck.valid){
                reject({status: false, statusText: 'proposal id is requried for upwork projects'});
                return;
            }
            if(!req.body.projectIcon && Object.keys(req.body.projectIcon)?.length){
                reject({status: false, statusText: 'project icon is requried'});
                return;
            }
            const collectionPromises = [
                MongoDbCrudOpration(companyId, {type: dbCollections.SETTINGS,data: [{name : settingsCollectionDocs.PROJECT_STATUS}]}, "find"),
                MongoDbCrudOpration(companyId, {type: dbCollections.SETTINGS,data: [{name : settingsCollectionDocs.TASK_STATUS}]}, "find"),
                MongoDbCrudOpration(companyId, {type: dbCollections.SETTINGS,data: [{name : settingsCollectionDocs.TASK_TYPE}]}, "find"),
                MongoDbCrudOpration(companyId, {type: dbCollections.APPS,data: [{}]}, "find"),
                MongoDbCrudOpration(companyId, {type: dbCollections.PROJECT_TAB_COMPONENTS,data: [{}]}, "find")
            ]
            Promise.allSettled(collectionPromises).then(async(results) => {
                let rejected = results.filter((x) => x.status === 'rejected');
                if (rejected.length === 0) {
                    let resultsValue = results.map((x) => x.value);
                    let createProjectObject = req.body;
                    // Same object as req.body, so the template merges below overwrite `apps`; keep the client's pick first.
                    const clientApps = Array.isArray(req.body.apps) ? [...req.body.apps] : null;
                    let appArray = [];
                    let tabComponentsArray = [];
                    //template
                    let updateProjectStatus = {};
                    let projectStatusArrayCheck = [];
                    let updateTaskStatus = {};
                    let TaskStatusArrayCheck = [];
                    let updateTaskTypeStatus = {};
                    let TaskTypeStatusArrayCheck = [];
                    const [projectStatusData, taskStatusData, taskTypeData, appsData, projectTabComponentsData] = resultsValue;
                    // A workspace can be missing one of these settings documents entirely
                    // (task_type is absent on workspaces created before it was seeded), and a
                    // template merge would then throw "cannot read properties of undefined".
                    // Reading through these keeps the merge a no-op instead of failing the
                    // whole project creation.
                    const settingsOf = (rows) => (Array.isArray(rows) && rows[0] && Array.isArray(rows[0].settings)) ? rows[0].settings : [];
                    // These seed the key counter for entries the template introduces. Left
                    // undefined (no settings document) every `+= 1` produced NaN, which stored
                    // as a null key — the project created, but nothing could be added to it
                    // because the schema needs a Number.
                    const totalOf = (rows) => (Array.isArray(rows) && rows[0] && Number.isFinite(Number(rows[0].totalStatus))) ? Number(rows[0].totalStatus) : 0;
                    const projectStatusSettings = settingsOf(projectStatusData);
                    const taskStatusSettings = settingsOf(taskStatusData);
                    const taskTypeSettings = settingsOf(taskTypeData);
                    appsData.forEach(element => {
                        appArray.push(element);
                    });
                    projectTabComponentsData.forEach(element => {
                        tabComponentsArray.push(element) ;
                    });
                    if(req.body.isTemplate === true){
                        try {
                            const projectStatusMergedArray = createProjectObject.projectStatusData.map(item => {
                                const valueItem = projectStatusSettings.find(value => value.key === item.key);
                                if (valueItem) {
                                    return Object.assign(
                                        {},
                                        item, 
                                        {
                                            value: valueItem.value,
                                            backgroundColor:valueItem.backgroundColor,
                                            name:valueItem.name,
                                            textColor:valueItem.textColor
                                        }
                                    );
                                }
                                return item;
                            });
                            const taskStatusMergedArray = createProjectObject.taskStatusData.map(item => {
                                const valueItem = taskStatusSettings.find(value => value.key === item.key);
                                if (valueItem) {
                                    return Object.assign(
                                        {},
                                        item, 
                                        {
                                            bgColor:valueItem.bgColor,
                                            name:valueItem.name,
                                            textColor:valueItem.textColor
                                        }
                                    );
                                }
                                return item;
                            });
                            const taskTypeMergedArray = createProjectObject.taskTypeCounts.map(item => {
                                const valueItem = taskTypeSettings.find(value => value.key === item.key);
                                if (valueItem) {
                                    return Object.assign(
                                        {},
                                        item, 
                                        {
                                            value: valueItem.value,
                                            name:valueItem.name,
                                            taskImage:valueItem.taskImage
                                        }
                                    );
                                }
                                return item;
                            });
                            const projectAppMergedArray = createProjectObject.apps.map(item => {
                                const valueItem = appArray.find(value => JSON.parse(JSON.stringify(value))?._id === item._id);
                                if (valueItem) {
                                    return valueItem.key;
                                }
                                return item;
                            });
                            const projectRequiredComponent = createProjectObject.ProjectRequiredComponent.map(item => {
                                const valueItem = tabComponentsArray.find(value => JSON.parse(JSON.stringify(value))?._id === item._id);
                                if (valueItem) {
                                    return Object.assign(
                                        {},
                                        item, 
                                        {
                                            activeIcon:valueItem.activeIcon,
                                            icon:valueItem.icon,
                                            createdAt:valueItem.createdAt ? valueItem.createdAt.seconds ? new Date(valueItem.createdAt.seconds * 1000) : new Date(valueItem.createdAt) : new Date(),
                                            keyName:valueItem.keyName,
                                            name:valueItem.name,
                                            updatedAt:valueItem.updatedAt ? valueItem.updatedAt.seconds ? new Date(valueItem.updatedAt.seconds * 1000) : new Date(valueItem.updatedAt) : new Date()
                                        }
                                    );
                                }
                                return item;
                            });
                            createProjectObject.projectStatusData = projectStatusMergedArray;
                            createProjectObject.taskStatusData = taskStatusMergedArray;
                            createProjectObject.taskTypeCounts = taskTypeMergedArray;
                            createProjectObject.apps = projectAppMergedArray;
                            createProjectObject.ProjectRequiredComponent = projectRequiredComponent;
                        } catch (error) {
                            reject({status: false, statusText: error});
                            logger.error(`Error ${error}`);
                        }
                    }else{
                        if(createProjectObject.useTemplateProj === 'category'){
                            try {
                                    if(projectTemplate.length <= 0){
                                        reject({status: false, statusText: 'error in getting template with category'});
                                        return;
                                    }
                                    let projectTemplateData = pickGlobalTemplate(createProjectObject.TemplateId);
                                    let incrementProjectStatus = totalOf(projectStatusData);
                                    let incrementTask = totalOf(taskStatusData);
                                    let incrementTaskType = totalOf(taskTypeData);
                                    const projectStatusMergedTempArray = projectTemplateData.projectStatusData.map(item => {
                                    const valueItem = projectStatusSettings.find(value => value.name.toLowerCase() === item.name.toLowerCase());
                                        if (valueItem) {
                                            return Object.assign(
                                                {},
                                                {
                                                    value: valueItem.value,
                                                    backgroundColor:valueItem.backgroundColor,
                                                    key:valueItem.key,
                                                    textColor:valueItem.textColor,
                                                    name:item.name,
                                                    type:item.type
                                                }
                                            );
                                        }else{
                                            if(item.name){
                                                incrementProjectStatus += 1;
                                                const objectStatus = Object.assign(
                                                    {},
                                                    {
                                                        key:incrementProjectStatus,
                                                        value: item.value,
                                                        backgroundColor:item.backgroundColor,
                                                        textColor:item.textColor,
                                                        name:item.name,
                                                        type:item.type
                                                    }
                                                );
                                                updateProjectStatus.totalStatus = incrementProjectStatus;
                                                projectStatusArrayCheck.push(objectStatus);
                                                return objectStatus;
                                            }
                                        }
                                        return item;
                                    });
                                    
                                    const taskStatusMergedTempArray = projectTemplateData.taskStatusData.map(item => {
                                        const valueItem = taskStatusSettings.find(value => value.name.toLowerCase() === item.name.toLowerCase());
                                        if (valueItem) {
                                            return Object.assign(
                                                {},
                                                {
                                                    bgColor:valueItem.bgColor,
                                                    key:valueItem.key,
                                                    textColor:valueItem.textColor,
                                                    name:item.name,
                                                    type:item.type
                                                }
                                            );
                                        }else{
                                            if(item.name){
                                                incrementTask += 1;
                                                const objectStatus = Object.assign(
                                                    {},
                                                    {
                                                        bgColor:item.bgColor,
                                                        name:item.name,
                                                        textColor:item.textColor,
                                                        key:incrementTask,
                                                        type:item.type
                                                    }
                                                );
                                                updateTaskStatus.totalStatus = incrementTask;
                                                TaskStatusArrayCheck.push(objectStatus);
                                                return objectStatus;
                                            }
                                        }
                                        return item;
                                    });
                                    const taskTypeMergedTempArray = projectTemplateData.TemplateTaskType.map(item => {
                                        const valueItem = taskTypeSettings.find(value => value.name.toLowerCase() === item.name.toLowerCase());
                                        if (valueItem) {
                                            return Object.assign(
                                                {},
                                                {
                                                    value: valueItem.value,
                                                    key:valueItem.key,
                                                    taskImage:valueItem.taskImage,
                                                    name:item.name,
                                                    iconType: valueItem.iconType || 'upload',
                                                    iconValue: valueItem.iconValue || '',
                                                    iconColor: valueItem.iconColor || null,
                                                    statusShape: templateTaskTypeStatusShape({ ...valueItem, ...item })
                                                }
                                            );
                                        }else{
                                            if(item.name){
                                                incrementTaskType += 1;
                                                const objectStatus = Object.assign(
                                                    {},
                                                    {
                                                        value: item.value,
                                                        name:item.name,
                                                        taskImage:item.taskImage,
                                                        key:incrementTaskType,
                                                        iconType: item.iconType || 'upload',
                                                        iconValue: item.iconValue || '',
                                                        iconColor: item.iconColor || null,
                                                        statusShape: templateTaskTypeStatusShape(item)
                                                    }
                                                );
                                                updateTaskTypeStatus.totalStatus = incrementTaskType;
                                                TaskTypeStatusArrayCheck.push(objectStatus);
                                                return objectStatus;
                                            }
                                        }
                                        return item;
                                    });

                                    const projectAppMergedTempArray = projectTemplateData.apps.map(item => {
                                        const valueItem = appArray.find(value => value.name === item.name);
                                        if (valueItem) {
                                            return valueItem.key;
                                        }
                                        return item;
                                    });
                                    const projectRequiredTempComponent = projectTemplateData.TemplateRequiredComponent.map(item => {
                                        const valueItem = tabComponentsArray.find(value => value.name === item.name);
                                        if (valueItem) {
                                            return Object.assign(
                                                {},
                                                {
                                                    activeIcon:valueItem.activeIcon,
                                                    icon:valueItem.icon,
                                                    createdAt:valueItem.createdAt ? valueItem.createdAt.seconds ? new Date(valueItem.createdAt.seconds * 1000) : new Date(valueItem.createdAt) : new Date(),
                                                    keyName:valueItem.keyName,
                                                    name:valueItem.name,
                                                    updatedAt:valueItem.updatedAt ? valueItem.updatedAt.seconds ? new Date(valueItem.updatedAt.seconds * 1000) : new Date(valueItem.updatedAt) : new Date(),
                                                    _id: valueItem.id ?  valueItem.id : JSON.parse(JSON.stringify(valueItem._id)),
                                                    setAsDefault:item.setAsDefault,
                                                    viewStatus:item.viewStatus
                                                }
                                            );
                                        }
                                        return item;
                                    });
                                    createProjectObject.projectStatusData = projectStatusMergedTempArray;
                                    createProjectObject.taskStatusData = taskStatusMergedTempArray;
                                    createProjectObject.taskTypeCounts = taskTypeMergedTempArray;
                                    createProjectObject.apps = projectAppMergedTempArray;
                                    createProjectObject.ProjectRequiredComponent = projectRequiredTempComponent;
                                    createProjectObject.status = createProjectObject.projectStatusData.filter((x) => x.type === 'default_active')[0].value;
                            } catch(err){
                                // Say what actually broke: this catch used to report a template
                                // problem for any failure in the merge, including a missing
                                // settings document, which sent debugging the wrong way.
                                reject({status: false, statusText: `error applying the category template: ${err && err.message ? err.message : err}`});
                                logger.error(`create project (category template): ${err && err.stack ? err.stack : err}`);
                            }
                        }else{
                            try{
                                await MongoDbCrudOpration(companyId, {type: dbCollections.PROJECT_TEMPLATES,data: [{_id: new mongoose.Types.ObjectId(createProjectObject.TemplateId)}]}, "findOne").then((res)=> {
                                    if(Object.keys(res).length <= 0){
                                        reject({status: false, statusText: 'error in getting template without category'})
                                        return;
                                    }
                                    const appTempArray = res.apps
                                        .filter(item => item.appStatus === true)
                                        .map(item => item.key);

                                    createProjectObject.projectStatusData = res.projectStatusData;
                                    createProjectObject.taskStatusData = res.taskStatusData;
                                    createProjectObject.taskTypeCounts = (res.TemplateTaskType || []).map((type) => ({
                                        ...type,
                                        statusShape: templateTaskTypeStatusShape(type),
                                    }));
                                    createProjectObject.apps = appTempArray;
                                    createProjectObject.ProjectRequiredComponent = res.TemplateRequiredComponent;
                                    createProjectObject.status = createProjectObject.projectStatusData.filter((x) => x.type === 'default_active')[0].value
                                }).catch((err)=>{
                                    reject({status: false, statusText: 'error in getting template without category'})
                                    logger.error(`without category: ${err}`);
                                });
                            } catch(err) {
                                reject({status: false, statusText: 'error in getting template without category'})
                                logger.error(`without category: ${err}`);
                            }
                        }
                    }
                    if (clientApps) {
                        createProjectObject.apps = pickKnownApps(clientApps, appArray);
                    }
                    // Every branch above can leave an entry whose view the company's catalogue does
                    // not carry, and the project view bar cannot render an entry with no id.
                    createProjectObject.ProjectRequiredComponent = withViewIds(createProjectObject.ProjectRequiredComponent, tabComponentsArray);
                    createProjectObject.skills = await resolveProjectSkills(companyId, createProjectObject.skills);
                    createProjectObject.DueDate = createProjectObject.DueDate ? new Date(createProjectObject.DueDate) : '';
                    createProjectObject.viewColumn = [
                        {
                            label: "Chat",
                            key: "commentCounts",
                            postition: 0,
                            show:true
                        },
                        {
                            label: "Assignee",
                            key: "AssigneeUserId",
                            funcPermission: 'task.task_assignee',
                            postition: 1,
                            show:true
                        },
                        {
                            label: "Due Date",
                            key: "DueDate",
                            funcPermission: 'task.task_due_date',
                            postition: 2,
                            show:true
                        },
                        {
                            label: "Priority",
                            key: "Task_Priority",
                            funcPermission: 'task.task_priority',
                            appPermission: 'Priority',
                            postition: 3,
                            show:true
                        },
                        {
                            label: "Key",
                            key: "TaskKey",
                            postition: 4,
                            show:true
                        },
                        {
                            label: "Created Date",
                            key: "created_date",
                            postition: 5,
                            show:true
                        },
                        {
                            label: "Created By",
                            key: "created_by",
                            postition: 6,
                            show:true
                        }
                    ] 
                    if (!hasCurrency(createProjectObject.ProjectCurrency)) {
                        createProjectObject.ProjectCurrency = await defaultCurrencyOf(companyId);
                    }
                    let customFieldVal = JSON.parse(JSON.stringify(createProjectObject.customFiedlsValue || []));
                    createProjectObject._id = new mongoose.Types.ObjectId(createProjectObject?._id);
                    // "Include the sample tasks" plus the team's setup answer become rows for
                    // seedTemplateSamples, which is the single seeding path.
                    if (createProjectObject.includeSampleTasks === true && !createProjectObject.sampleTaskRows) {
                        const focus = normaliseFocus(createProjectObject.sampleFocus || focusForTemplate(pickGlobalTemplate(createProjectObject.TemplateId)));
                        createProjectObject.sampleTaskRows = sampleTaskNamesFor(focus)
                            .map((name) => [name, 'An example task. Open it, try the controls, then delete it.']);
                    }
                    delete createProjectObject?.isTemplate;
                    delete createProjectObject?.useTemplateProj;
                    delete createProjectObject?.customFiedlsValue;
                    // Kept for seedTemplateSamples, which runs after the project is saved.
                    const includeSampleTasks = createProjectObject.includeSampleTasks;
                    delete createProjectObject?.includeSampleTasks;
                    delete createProjectObject?.sampleFocus;
                    let finalObj = {
                        type: dbCollections.PROJECTS,
                        data: createProjectObject
                    }
                    MongoDbCrudOpration(companyId, finalObj, "save").then(async (respone) => {
                        const newSettingsRows = [
                            [settingsCollectionDocs.PROJECT_STATUS, projectStatusArrayCheck],
                            [settingsCollectionDocs.TASK_STATUS, TaskStatusArrayCheck],
                            [settingsCollectionDocs.TASK_TYPE, TaskTypeStatusArrayCheck],
                        ].filter(([, rows]) => rows && rows.length > 0);
                        try {
                            await Promise.all(newSettingsRows.map(([name, rows]) => MongoDbCrudOpration(companyId, {
                                type: dbCollections.SETTINGS,
                                data: [
                                    { name },
                                    {
                                        $push: { settings: { $each: rows.map((setting) => ({ ...setting })) } },
                                        $inc: { totalStatus: rows.length }
                                    }
                                ]
                            }, "updateOne")));
                        } catch (err) {
                            logger.error(`add template settings: ${err}`);
                            exports.deleteProject(respone, companyId);
                            reject({status: false, statusText: 'error in creating project'});
                            return;
                        }

                        let customResponce;
                        if(customFieldVal.length > 0) {
                            const finalCustonArray = customFieldVal.map((ele)=>{return {...ele,userId:createProjectObject?.projectCreatedBy || '',type:'task',global:false,projectId:[respone?._id?.toString()]}});
                            try {
                                customResponce = await MongoDbCrudOpration(companyId, { type: dbCollections.CUSTOM_FIELDS, data: [finalCustonArray] }, "insertMany");
                            } catch (e) {
                                logger.error(`error in add create project: ${e}`);
                                exports.deleteProject(respone, companyId);
                                reject({status: false, statusText: 'error in creating project'});
                                return;
                            }
                            await announceFields(companyId, 'insert');
                        }

                        // Awaited because clients create their first task straight from this response and a task needs a sprint.
                        const sprintRes = await addSprintFun({
                            body: {
                                companyId,
                                projectId: respone._id,
                                sprintName: 'List',
                                userData:{},
                                projectName: createProjectObject.ProjectName
                            }
                        }).catch((err) => err || { status: false });
                        if (!(sprintRes && sprintRes.status === true && sprintRes.data && sprintRes.data._id)) {
                            logger.error(`Create Sprint Error: ${failureReason(sprintRes)}`);
                            exports.deleteProject(respone, companyId);
                            reject({status: false, statusText: 'error in creating project'});
                            return;
                        }

                        const result = {status: true, statusText: 'createProject added successfully', data: respone};
                        if(customFieldVal.length > 0) result.customFieldVal = customResponce;
                        resolve(result);

                        Promise.resolve(seedTemplateSamples(respone, { ...createProjectObject, includeSampleTasks }, sprintRes)).catch((err) => {
                            logger.error(`seedTemplateSamples: ${err && err.message ? err.message : err}`);
                        });
                    }).catch((err)=>{
                        reject({status: false, statusText: err});
                        logger.error(`add create project: ${err}`);
                    });
                } else {
                    // BUG-018 / #72 fix: the existing else already rejected
                    // the outer Promise (so the audit's literal "hangs"
                    // claim never reproduced — `Promise.allSettled` never
                    // rejects either, so the outer .then always fires).
                    // The real bug was that every per-query reason in
                    // `rejected` was discarded. Surface the actual reasons
                    // so the caller and the log have something to debug.
                    const reasons = rejected.map((r, idx) => ({
                        index: idx,
                        reason: r && r.reason && r.reason.message
                            ? r.reason.message
                            : String(r && r.reason !== undefined ? r.reason : 'unknown'),
                    }));
                    logger.error(`createProject prerequisite query failures (${rejected.length}/${results.length}): ${JSON.stringify(reasons)}`);
                    reject({
                        status: false,
                        statusText: 'error in createProject prerequisites',
                        rejectedCount: rejected.length,
                        totalCount: results.length,
                        reasons,
                    });
                }
            }).catch((error) => {
                reject({status: false, statusText: error});
                // Handle errors that might occur during fetching the data
                logger.error(`Promise Error: ${error}`);
            });
        }catch(err){
            reject({status: false, statusText: err});
            logger.error(`createProject: ${err}`);
        }
    })
}

exports.checkProjectCount = (requestFor,companyData) => { 
    return new Promise((resolve,reject) => {
        try {
            if(companyData?.planFeature === undefined){
                reject(false);
            }
            let maxProject = companyData?.planFeature.project;
            let projectCount = companyData?.projectCount?.projectCount || 0;
            if(maxProject === null) {
                //request specific type
                resolve(exports.checkSpecificTypeCount(requestFor,companyData))
            } else {
                let mainAvailable = maxProject - projectCount;

                if(mainAvailable >= 0) {
                    //request specific type
                    resolve(exports.checkSpecificTypeCount(requestFor,companyData))
                } else {
                    reject(false)
                }
            }
        } catch (error) {
            reject(error);
        }
    })
}

exports.checkSpecificTypeCount= (requestFor,companyData) => {
    try {
        let maxPublicProject = companyData?.planFeature.maxPublicProject;
        let maxPrivateProject = companyData?.planFeature.maxPrivateProject;
        let projectPublicCount = companyData?.projectCount?.publicCount || 0;
        let projectPrivateCount = companyData?.projectCount?.privateCount || 0;
        if(requestFor === 'public') {
            if(maxPublicProject === null) {
                return true
            } else {
                let available = maxPublicProject - projectPublicCount
    
                if(available >= 0) {
                    return true
                } else {
                    return false
                }
            }
        } else if(requestFor === 'private') {
            if(maxPrivateProject === null) {
                return true
            } else {
                let available = maxPrivateProject - projectPrivateCount
    
                if(available >= 0) {
                    return true
                } else {
                    return false
                }
            }
        }
    } catch (error) {
        logger.error(`Error in check Plan: ${error}`)
    }
}

exports.deleteProject = (data,companyId) => {
    try {
        let obj = {
            type: SCHEMA_TYPE.PROJECTS,
            data: [
                {
                    _id: new mongoose.Types.ObjectId(data._id)
                }
            ]
        }
        MongoDbCrudOpration(companyId, obj, "deleteOne").catch(err => {
            logger.error(`deleteProject: ${err}`);
        });
    } catch (error) {
        logger.error(`deleteProject: ${error}`);
    }
}

// Rolls back the increment `checkProjectPlan` already applied, for a creation that
// never produced a project. The delete path decrements on its own transition, so the
// two can never both fire for the same project.
exports.removeProjectCount = (companyId,isPrivateSpace) => {
    try {
        stepProjectCount(companyId, isPrivateSpace, -1).catch((error) => {
            logger.error(`removeProjectCount ${companyId}: ${error && error.message ? error.message : error}`);
        });
    } catch (error) {
        logger.error(`ERROR: ${error}`);
    }
}

exports.decorateGlobalTemplates = (templates, teamFocus) => {
    const focus = teamFocus ? normaliseFocus(teamFocus) : '';
    const list = (Array.isArray(templates) ? templates : []).map((tpl) => {
        const plain = JSON.parse(JSON.stringify(tpl));
        plain.focus = focusForTemplate(plain);
        plain.sampleTaskCount = SAMPLE_TASK_COUNT;
        plain.sampleTaskNames = sampleTaskNamesFor(plain.focus);
        return plain;
    });
    if(!focus) return list;
    return list
        .map((tpl, index) => ({ tpl, index }))
        .sort((a, b) => (a.tpl.focus === focus ? 0 : 1) - (b.tpl.focus === focus ? 0 : 1) || a.index - b.index)
        .map((x) => x.tpl);
};

exports.getGlobalTemplate = (req,res) => {
    try {
        getCachedGlobalTemplateData().then((resp) => {
            res.send({ status: true, statusText: exports.decorateGlobalTemplates(resp.statusText, req.body?.teamFocus) });
        }).catch((error) => {
            res.send({status: false,statusText: error});
        })
    } catch (error) {
        res.send({status: false,statusText: error});
    }
}
