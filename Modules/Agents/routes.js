const ctrl = require('./controller');
const memoryCtrl = require('./memoryController');
const skillsCtrl = require('./skillsController');
const metricsCtrl = require('./metricsController');
const schedulesCtrl = require('./schedulesController');
const builderCtrl = require('./builderController');
const chatCtrl = require('./chatController');
const projectPolicyCtrl = require('./projectPolicyController');
const projectLimitsCtrl = require('./projectLimitsController');
const projectManagerCtrl = require('./manager/controller');
const standingApprovalsCtrl = require('./standingApprovalsController');
const changeNoticeCtrl = require('./changeNoticeController');
const roleSkillCtrl = require('./roleSkillController');
const rolePlaybookCtrl = require('./rolePlaybookController');
const computersCtrl = require('./computersController');
const choicesCtrl = require('./choicesController');
const teamsCtrl = require('./teamsController');
const computerWorkCtrl = require('./computerWorkController');
const { agentPerimeter } = require('./guard');
const { setByPerson, decidedByPerson } = require('./personDecides');

exports.init = (app) => {
    // The perimeter runs for every request an agent token makes, before any module
    // route: the routes the registry does not name refuse and audit the attempt.
    app.use(agentPerimeter);

    // JWT + companyId: setMiddleware lists the /api/v2/agents prefix. Literal paths
    // come before /:id so they are never swallowed by the param route.
    app.get('/api/v2/agents/registry', ctrl.getRegistry);
    app.get('/api/v2/agents/connectors', ctrl.getConnectors);
    app.get('/api/v2/agents/manifest', skillsCtrl.agentManifest);
    app.get('/api/v2/agents/spend', ctrl.spend);
    app.get('/api/v2/agents/team', ctrl.teamBoard);
    app.get('/api/v2/agents/team/standup', ctrl.myStandup);
    app.get('/api/v2/agents/routable', ctrl.routableTasks);
    app.get('/api/v2/agents/runnable', ctrl.runnableAgents);
    app.get('/api/v2/agents/connected', projectManagerCtrl.getConnectedAgents);
    app.get('/api/v2/agents/changes', changeNoticeCtrl.getChanges);
    app.get('/api/v2/agents/chat/usable', chatCtrl.usableAgents);
    app.post('/api/v2/agents/chat/direct', chatCtrl.openDirect);
    app.get('/api/v2/agents/pipeline', ctrl.pipelineTasks);
    app.get('/api/v2/agents/release', ctrl.releaseCandidate);
    app.post('/api/v2/agents/workspace-guide', setByPerson('agent.workspace_guide.add'), ctrl.addWorkspaceGuide);
    app.post('/api/v2/agents/pause-all', setByPerson('agent.pause_all'), ctrl.pauseAll);
    app.post('/api/v2/agents/draft', builderCtrl.draftAgent);
    app.get('/api/v2/agents/settings', ctrl.getSettings);
    app.put('/api/v2/agents/settings', setByPerson('agent.settings.edit'), ctrl.putSettings);
    app.get('/api/v2/agents/budget', ctrl.getBudget);
    app.get('/api/v2/agents/models', ctrl.getModels);
    app.get('/api/v2/agents/routing-policy', ctrl.getRoutingPolicy);
    app.put('/api/v2/agents/routing-policy', setByPerson('agent.routing_policy.edit'), ctrl.putRoutingPolicy);
    app.get('/api/v2/agents/metrics', metricsCtrl.getMetrics);
    app.get('/api/v2/agents/alerts', metricsCtrl.getAlerts);
    app.post('/api/v2/agents/alerts/evaluate', metricsCtrl.evaluateAlerts);

    app.get('/api/v2/agents/roles', rolePlaybookCtrl.listRoles);
    app.put('/api/v2/agents/roles/:blueprint/:slug/playbook', rolePlaybookCtrl.putRolePlaybook);
    app.delete('/api/v2/agents/roles/:blueprint/:slug/playbook', rolePlaybookCtrl.deleteRolePlaybook);
    app.get('/api/v2/agents/roles/:blueprint/:slug/skill', roleSkillCtrl.downloadRoleSkill);

    app.get('/api/v2/agents/skills/catalogues', skillsCtrl.getCatalogues);
    app.get('/api/v2/agents/skills/egress-check', skillsCtrl.egressCheck);
    app.get('/api/v2/agents/skills', skillsCtrl.listSkills);
    app.post('/api/v2/agents/skills', setByPerson('agent.skill.create'), skillsCtrl.createSkill);
    app.post('/api/v2/agents/skills/:key/dry-run', skillsCtrl.dryRunSkill);
    app.post('/api/v2/agents/skills/:key/approve', setByPerson('agent.skill.approve'), skillsCtrl.decideSkill(true));
    app.post('/api/v2/agents/skills/:key/decline', setByPerson('agent.skill.decline'), skillsCtrl.decideSkill(false));
    app.get('/api/v2/agents/skills/:key', skillsCtrl.getSkill);
    app.put('/api/v2/agents/skills/:key', setByPerson('agent.skill.update'), skillsCtrl.updateSkill);
    app.delete('/api/v2/agents/skills/:key', setByPerson('agent.skill.retire'), skillsCtrl.retireSkill);

    app.get('/api/v2/agents/memory/project/:projectId', memoryCtrl.getProjectMemory);
    app.post('/api/v2/agents/memory/project/:projectId', setByPerson('agent.memory.add'), memoryCtrl.addProjectMemory);
    app.put('/api/v2/agents/memory/:id', setByPerson('agent.memory.update'), memoryCtrl.updateMemory);
    app.get('/api/v2/agents/preferences', memoryCtrl.getPreferences);
    app.put('/api/v2/agents/preferences', setByPerson('agent.preferences.edit'), memoryCtrl.putPreferences);

    app.get('/api/v2/agents/reports', schedulesCtrl.listReports);
    app.get('/api/v2/agents/reports/:id', schedulesCtrl.getReport);

    // AlianHub Agents on a person's PC signs in as that person; a token of any kind is refused.
    app.get('/api/v2/agents/computers', decidedByPerson('agent.computer.manage'), computersCtrl.listComputers);
    app.post('/api/v2/agents/computers', decidedByPerson('agent.computer.manage'), computersCtrl.registerComputer);
    app.post('/api/v2/agents/computers/:id/alive', decidedByPerson('agent.computer.manage'), computersCtrl.computerAlive);
    app.delete('/api/v2/agents/computers/:id', decidedByPerson('agent.computer.manage'), computersCtrl.removeComputer);
    app.patch('/api/v2/agents/computers/:id', decidedByPerson('agent.computer.manage'), computersCtrl.renameComputer);
    app.put('/api/v2/agents/computers/:id/agents/:agentId', decidedByPerson('agent.computer.manage'), computersCtrl.switchAgent);
    app.get('/api/v2/agents/on-computer', decidedByPerson('agent.computer.manage'), computersCtrl.agentsOnComputer);
    app.get('/api/v2/agents/runs/waiting', decidedByPerson('agent.computer.run'), computersCtrl.waitingRuns);
    app.post('/api/v2/agents/runs/:id/take', decidedByPerson('agent.computer.run'), computersCtrl.takeRun);
    app.post('/api/v2/agents/runs/:id/passes', decidedByPerson('agent.computer.run'), computersCtrl.runPasses);
    app.post('/api/v2/agents/runs/:id/state', decidedByPerson('agent.computer.run'), computersCtrl.runState);
    app.post('/api/v2/agents/:agentId/talks', decidedByPerson('agent.computer.run'), computersCtrl.startTalk);
    app.post('/api/v2/agents/runs/:id/talk', decidedByPerson('agent.computer.run'), computerWorkCtrl.postTalk);
    app.get('/api/v2/agents/runs/:id/talk', decidedByPerson('agent.computer.run'), computerWorkCtrl.getTalk);
    app.get('/api/v2/agents/chat/jobs', decidedByPerson('agent.computer.run'), chatCtrl.agentJobs);
    app.get('/api/v2/agents/questions', decidedByPerson('agent.computer.run'), computerWorkCtrl.listQuestions);
    app.post('/api/v2/agents/proposals/:id/change', decidedByPerson('agent.computer.run'), computerWorkCtrl.changeProposal);
    app.get('/api/v2/agents/apps', decidedByPerson('agent.computer.manage'), computerWorkCtrl.listApps);
    app.put('/api/v2/agents/:agentId/apps/:appKey', setByPerson('agent.update'), computerWorkCtrl.switchApp);
    app.get('/api/v2/agents/lessons', decidedByPerson('agent.lesson.manage'), computerWorkCtrl.listLessons);
    app.post('/api/v2/agents/lessons', decidedByPerson('agent.lesson.manage'), computerWorkCtrl.createLesson);
    app.delete('/api/v2/agents/lessons/:id', decidedByPerson('agent.lesson.manage'), computerWorkCtrl.deleteLesson);
    app.get('/api/v2/agents/days', decidedByPerson('agent.computer.run'), computerWorkCtrl.listDays);
    app.get('/api/v2/agents/teams', decidedByPerson('agent.team.manage'), teamsCtrl.listTeams);
    app.post('/api/v2/agents/teams/draft', decidedByPerson('agent.team.manage'), teamsCtrl.draftTeam);
    app.get('/api/v2/agents/teams/ready-made', decidedByPerson('agent.team.manage'), teamsCtrl.readyMadeTeams);
    app.post('/api/v2/agents/teams', decidedByPerson('agent.team.manage'), teamsCtrl.createTeam);
    app.put('/api/v2/agents/teams/:id', decidedByPerson('agent.team.manage'), teamsCtrl.updateTeam);
    app.delete('/api/v2/agents/teams/:id', decidedByPerson('agent.team.manage'), teamsCtrl.removeTeam);
    app.post('/api/v2/agents/teams/:id/jobs', decidedByPerson('agent.team.job'), teamsCtrl.teamJob);

    app.get('/api/v2/agents/runs/summary', ctrl.runSummary);
    app.get('/api/v2/agents/runs', ctrl.listRuns);
    app.post('/api/v2/agents/runs', ctrl.startRun);
    app.get('/api/v2/agents/runs/:id', ctrl.getRun);
    app.get('/api/v2/agents/runs/:id/replay', ctrl.getRunReplay);
    app.post('/api/v2/agents/runs/:id/stop', setByPerson('agent.run.stop'), ctrl.stopRun);
    app.post('/api/v2/agents/runs/:id/revert', setByPerson('agent.run.revert'), ctrl.revertRun);

    app.get('/api/v2/agents/proposals', ctrl.listProposals);
    app.post('/api/v2/agents/proposals', ctrl.createProposal);
    app.post('/api/v2/agents/proposals/:id/approve', ctrl.approveProposal);
    app.post('/api/v2/agents/proposals/:id/decline', ctrl.declineProposal);
    app.post('/api/v2/agents/proposals/:id/undo', ctrl.undoProposal);

    app.get('/api/v2/agents/account', ctrl.getAccount);
    app.put('/api/v2/agents/account', setByPerson('agent.account.link'), ctrl.linkAccount);
    app.delete('/api/v2/agents/account', setByPerson('agent.account.unlink'), ctrl.unlinkAccount);
    app.get('/api/v2/agents/policy', ctrl.getPolicy);
    app.put('/api/v2/agents/policy', ctrl.setPolicy);
    app.get('/api/v2/agents/master-rules', ctrl.getMasterRules);
    app.put('/api/v2/agents/master-rules', ctrl.setMasterRules);
    app.get('/api/v2/agents/project-policy/:projectId', projectPolicyCtrl.getProjectPolicy);
    app.put('/api/v2/agents/project-policy/:projectId', projectPolicyCtrl.putProjectPolicy);
    app.get('/api/v2/agents/project-limits/:projectId', projectLimitsCtrl.getProjectLimits);
    app.put('/api/v2/agents/project-limits/:projectId', projectLimitsCtrl.putProjectLimits);
    app.get('/api/v2/agents/standing-approvals/:projectId', standingApprovalsCtrl.listStanding);
    app.delete('/api/v2/agents/standing-approvals/:projectId/:id', standingApprovalsCtrl.endStanding);
    app.get('/api/v2/agents/project-manager/:projectId', projectManagerCtrl.getProjectManager);
    app.put('/api/v2/agents/project-manager/:projectId', projectManagerCtrl.putProjectManager);
    app.get('/api/v2/agents/work-queue/held', projectManagerCtrl.getHeldTasks);
    app.get('/api/v2/agents/work-queue/task/:taskId', projectManagerCtrl.getTaskQueue);
    app.post('/api/v2/agents/work-queue/task/:taskId/hand-over', projectManagerCtrl.postHandOver);
    app.post('/api/v2/agents/work-queue/:itemId/take-back', projectManagerCtrl.postTakeBack);

    app.get('/api/v2/agents', ctrl.listAgents);
    app.post('/api/v2/agents', setByPerson('agent.create'), ctrl.createAgent);
    app.put('/api/v2/agents/:id', setByPerson('agent.update'), ctrl.updateAgent);
    app.delete('/api/v2/agents/:id', setByPerson('agent.delete'), ctrl.deleteAgent);
    app.post('/api/v2/agents/:id/pause', setByPerson('agent.pause'), ctrl.setPaused(true));
    app.post('/api/v2/agents/:id/resume', setByPerson('agent.resume'), ctrl.setPaused(false));
    app.post('/api/v2/agents/:id/approve', setByPerson('agent.approve'), ctrl.decideAgent(true));
    app.post('/api/v2/agents/:id/decline', setByPerson('agent.decline'), ctrl.decideAgent(false));
    app.get('/api/v2/agents/:id/choices', choicesCtrl.getChoices);
    app.put('/api/v2/agents/:id/choices', setByPerson('agent.choices.edit'), choicesCtrl.putChoices);
    app.get('/api/v2/agents/:id/schedules', schedulesCtrl.listSchedules);
    app.post('/api/v2/agents/:id/schedules', setByPerson('agent.schedule.create'), schedulesCtrl.createSchedule);
    app.put('/api/v2/agents/:id/schedules/:scheduleId', setByPerson('agent.schedule.update'), schedulesCtrl.updateSchedule);
    app.delete('/api/v2/agents/:id/schedules/:scheduleId', setByPerson('agent.schedule.delete'), schedulesCtrl.deleteSchedule);
    app.get('/api/v2/agents/:id/revisions', ctrl.listRevisions);
    app.post('/api/v2/agents/:id/revisions', setByPerson('agent.revision.create'), ctrl.createRevision);
    app.get('/api/v2/agents/:id/revisions/:n', ctrl.getRevision);
    app.post('/api/v2/agents/:id/revisions/:n/promote', setByPerson('agent.revision.promote'), ctrl.promoteRevision);
    app.post('/api/v2/agents/:id/revisions/:n/rollback', setByPerson('agent.revision.rollback'), ctrl.rollbackRevision);
    app.post('/api/v2/agents/:id/revisions/:n/decline', setByPerson('agent.revision.decline'), ctrl.declineRevision);
};
