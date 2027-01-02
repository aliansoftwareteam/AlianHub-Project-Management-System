const registry = require('./registry');
const taint = require('./taint');
const actionChoices = require('./actionChoices');

// The rule-based review an L2 run puts every change through. No model is
// consulted: the same agent, action, params and rating always give the same
// decision, and the reason is written so a person reading the run can check it.
// The never-list and allowedActions are absolute at every autonomy level. A
// tainted run (taint.js) proposes its risky and out-of-project writes. The person's choice for the kind of action
// (actionChoices.js), held to the workspace's master `limits` (masterRules.js), narrows all of it: "never" refuses,
// "ask" proposes a write and refuses a read.

const DECISION = Object.freeze({ ACT: 'act', PROPOSE: 'propose', REFUSE: 'refuse' });
const SCOPES = Object.freeze(['task', 'project', 'workspace']);
const REVIEW_LEVEL = 2;

const { isNever } = registry;

const isComplete = (r) => Boolean(r) && typeof r.write === 'boolean' && typeof r.reversible === 'boolean'
    && SCOPES.includes(r.scope) && typeof r.money === 'boolean';

const projectOf = ({ params, task, run }) => String(
    (params && params.projectId) || (task && task.ProjectID) || (run && run.projectId) || '',
);

const escalations = (rating) => [
    !rating.reversible ? 'cannot be undone' : '',
    rating.scope !== 'task' ? `reaches the whole ${rating.scope}` : '',
    rating.money ? 'touches money' : '',
].filter(Boolean);

/* `guestReadable`: a guest can read the task the change is on, where a comment can wait for a yes (./guestReach.js asksFirst). */
const decide = (args) => {
    const decided = decideByRules(args);
    if (decided.decision !== DECISION.ACT || !args.guestReadable || !require('./guestReach').asksFirst(args.agent, args.action)) return decided;
    return { ...decided, decision: DECISION.PROPOSE, reason: require('./guestReach').REASON };
};

function decideByRules({ agent = {}, action, params = {}, rating = null, run = null, task = null, targetProjectId = null, limits = null }) {
    const key = String(action || '');
    const out = (decision, reason) => ({ decision, reason, rating: isComplete(rating) ? { ...rating } : null });
    const refuse = (reason) => out(DECISION.REFUSE, reason);

    if (isNever(key)) return refuse(`An agent is never allowed to do this (${key}). The person has to do it in AlianHub.`);
    if (!registry.has(key)) return refuse(`That action is not available to agents (${key || 'none named'}).`);

    const allowed = Array.isArray(agent.allowedActions) ? agent.allowedActions.map(String) : [];
    if (allowed.length && !allowed.includes(key)) return refuse(`This connection is not allowed to use ${key}. Ask the person to allow it in AlianHub.`);

    const projects = Array.isArray(agent.projectIds) ? agent.projectIds.map(String) : [];
    const projectId = projectOf({ params, task, run });
    if (projects.length && !projects.includes(projectId)) return refuse(`This connection is limited to some projects, and ${projectId ? `project ${projectId}` : 'that place'} is not one of them. Ask the person to widen it in AlianHub.`);

    const check = registry.evaluate(key, { ...params, __proposal: true }, { allowedActions: allowed });
    if (!check.allowed) return refuse(check.reason);
    const chosen = actionChoices.choiceFor(agent, key, limits);
    if (chosen.choice === actionChoices.CHOICE.NEVER) return refuse(chosen.reason);
    if (!isComplete(rating)) return refuse(`${key} is not ready for agents to use yet.`);

    if (!rating.write) return chosen.choice === actionChoices.CHOICE.ASK ? refuse(chosen.reason) : out(DECISION.ACT, `${key} only reads`);
    // An empty projectIds grants reads — an L0 "answers only" agent has no other way
    // to work — but no writes: a write needs a project a person chose on purpose.
    if (!projects.length) return refuse(`${key} changes something, and this connection is not tied to a project. Ask the person which project to work in.`);
    if (chosen.choice === actionChoices.CHOICE.ASK) return out(DECISION.PROPOSE, chosen.reason);
    const autonomy = Number(agent.autonomy) || 0;
    if (autonomy < REVIEW_LEVEL) return out(DECISION.PROPOSE, `autonomy L${autonomy} proposes every write`);

    const entry = registry.get(key);
    if (entry.proposeOnly || entry.gate) return out(DECISION.PROPOSE, `${key} must be proposed${entry.gate === 'owner_admin' ? ' to an owner or admin' : ''}`);
    const routed = taint.routes(run);
    const risky = escalations(rating);
    if (risky.length) return out(DECISION.PROPOSE, `${key} ${risky.join(', ')}${routed ? `; ${taint.reasonFor(run)}` : ''}`);
    // Null is the run's own task; a named task whose project could not be read is ''.
    const target = targetProjectId === null || targetProjectId === undefined ? projectId : String(targetProjectId);
    if (routed && run.projectId && target !== String(run.projectId)) return out(DECISION.PROPOSE, `${key} changes something outside the project this run is for; ${taint.reasonFor(run)}`);
    return out(DECISION.ACT, `${key} is a reversible task-scoped write with no money in it`);
}

/* The built-in Workspace Guide is asked by a mention, so its one reply comment on that task posts at any autonomy;
 * every other write it makes still goes through decide(). */
const isMentionReply = ({ agent = {}, action, params = {}, run = null, task = null }) => Boolean(agent.builtIn)
    && agent.builtIn === require('./workspaceGuide').KEY
    && action === 'task.comment'
    && Boolean(run && run.trigger === 'mention' && task && task._id)
    && String(params.taskId || '') === String(task._id);

const mentionReply = (rating) => ({ decision: DECISION.ACT, reason: 'the Workspace Guide answers on the task it was mentioned on', rating: isComplete(rating) ? { ...rating } : null });

module.exports = { DECISION, SCOPES, REVIEW_LEVEL, decide, isMentionReply, mentionReply, escalations, isNever, isComplete };
