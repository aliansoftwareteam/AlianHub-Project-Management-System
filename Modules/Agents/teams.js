const mongoose = require('mongoose');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const audience = require('./agentAudience');
const agentApproval = require('./agentApproval');
const runs = require('./runs');
const abilities = require('./agentAbilities');
const readyTeams = require('./readyTeams');

// A team: one lead and one to five helpers, every one an agent that runs on its owner's computer. A job for
// the team is one run of the lead; each helper works in it with its own pass and its own rights.

const NOTE = 'teams.changed';
const HELPERS = Object.freeze({ MIN: 1, MAX: 5 });
const NAME_MAX = 60;
const DESCRIPTION_MAX = 500;
const FOLDER_MAX = 80;
const WORDS_MAX = 2000;
const NEW_AGENTS_MAX = HELPERS.MAX + 1;
const NEW_REF = 'new:';
const VISIBILITY = Object.freeze({ OWNER: 'owner' });
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const NEW_KEY = /^[a-z0-9_-]{1,40}$/;
const FOLDER_FORBIDDEN = /[<>:"/\\|?*]/;
const MOST_CAREFUL_AUTONOMY = 0;

const REFUSAL = Object.freeze({
    NOT_FOUND: 'Team not found.',
    NAME: `name must be 1 to ${NAME_MAX} characters.`,
    LEAD: 'leadId must name one of your agents that runs on your computer.',
    HELPERS: `helperIds must name ${HELPERS.MIN} to ${HELPERS.MAX} agents, each once and none of them the lead.`,
    MEMBER: 'This agent cannot be in your team: it must be an agent you may use that runs on your computer.',
    FOLDER: `folderName must be up to ${FOLDER_MAX} characters, without < > : " / \\ | ? *.`,
    NEW_AGENTS: `newAgents must be up to ${NEW_AGENTS_MAX} entries of { key, name, description?, role? }, each key once.`,
    ROLE: 'newAgents names a role AlianHub does not have.',
    NEW_REF: 'The team names a new agent that newAgents does not describe.',
    DESCRIPTION: `description must be up to ${DESCRIPTION_MAX} characters.`,
    NOTHING: 'Send name, description, leadId, helperIds or folderName.',
    WORDS: `words must say in 1 to ${WORDS_MAX} characters what the team is for.`,
    TEXT: `text must say in 1 to ${WORDS_MAX} characters what the team should do.`,
    WAITING: 'This team waits for an Owner or an Admin to approve its agents.',
});

const ROLES = Object.freeze([
    { key: 'planner', name: 'Planner', description: 'Breaks the job into steps, hands them out and puts the answer together.', words: ['plan', 'plans', 'planning', 'steps', 'schedule', 'organise', 'organize', 'break down', 'roadmap', 'outline', 'coordinate', 'prioritise', 'prioritize'] },
    { key: 'researcher', name: 'Researcher', description: 'Finds and reads what the job needs, and says what it found and where.', words: ['research', 'find', 'search', 'look up', 'look into', 'investigate', 'source', 'sources', 'compare', 'gather', 'collect', 'read', 'study'] },
    { key: 'writer', name: 'Writer', description: 'Writes the text the job asks for.', words: ['write', 'writes', 'writing', 'draft', 'blog', 'post', 'article', 'copy', 'document', 'docs', 'email', 'report', 'summary', 'summarise', 'summarize', 'letter', 'text'] },
    { key: 'checker', name: 'Checker', description: 'Checks the work for mistakes before it is handed back.', words: ['check', 'checks', 'review', 'proofread', 'verify', 'test', 'tests', 'qa', 'correct', 'fix', 'edit', 'quality', 'mistakes'] },
]);
const DEFAULT_ROLES = Object.freeze(['planner', 'researcher', 'writer']);

const isId = (id) => OBJECT_ID.test(String(id || ''));
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const teamQuery = (companyId, data, method) => MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_TEAMS, data }, method);
const LIVE = Object.freeze({ deletedAt: { $exists: false } });
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const says = (words, phrase) => new RegExp(`(^|[^a-z0-9])${escaped(phrase)}([^a-z0-9]|$)`).test(words);
const roleByKey = (key) => ROLES.find((role) => role.key === key);

const tellOwner = (companyId, ownerId, teamId) => require('./computerRuns').tellOwner(companyId, ownerId, NOTE, { teamId: String(teamId) });

const nameOf = (value) => {
    const name = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    return name && name.length <= NAME_MAX ? name : null;
};

const descriptionOf = (value) => {
    if (value === undefined || value === null) return { description: '' };
    const description = String(value).trim();
    return description.length <= DESCRIPTION_MAX ? { description } : { error: REFUSAL.DESCRIPTION };
};

const folderOf = (value) => {
    if (value === undefined || value === null || value === '') return { folderName: '' };
    const name = String(value).trim();
    if (!name || name.length > FOLDER_MAX || FOLDER_FORBIDDEN.test(name) || /^\.+$/.test(name) || Array.from(name).some((ch) => ch.charCodeAt(0) < 32)) return { error: REFUSAL.FOLDER };
    return { folderName: name };
};

const folderFromName = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, FOLDER_MAX);

/* The agents a person may put in a team: theirs to use, set to run on a computer, not deleted. */
const usableAgents = async (companyId, ownerId) => {
    const [rows, person] = await Promise.all([
        MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ runsOn: runs.RUNS_ON.COMPUTER, deletedStatusKey: { $ne: 1 } }, {}, { sort: { createdAt: 1 } }] }, 'find'),
        audience.personOf(companyId, ownerId),
    ]);
    return (rows || []).filter((agent) => audience.mayUse(agent, person));
};

const agentsById = async (companyId, ids) => {
    const wanted = [...new Set(ids.filter(isId).map(String))];
    if (!wanted.length) return new Map();
    const rows = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENTS, data: [{ _id: { $in: wanted.map(oid) } }] }, 'find');
    return new Map((rows || []).map((agent) => [String(agent._id), agent]));
};

const heldBackOf = (agent) => (agent ? require('./computerAgents').heldBackOf(agent) : 'deleted');

const memberOf = (agent, id, role, library) => ({
    _id: String(id), name: agent ? agent.name || '' : '', role, heldBack: heldBackOf(agent),
    roleName: agent ? abilities.roleNameOf(agent.role) : '', skills: agent ? abilities.skillsOf(agent, library) : [],
});

const openJobsOf = async (companyId, teamIds) => {
    if (!teamIds.length) return new Map();
    const rows = await MongoDbCrudOpration(companyId, { type: SCHEMA_TYPE.AGENT_RUNS, data: [{ teamId: { $in: teamIds }, status: { $in: [runs.STATUS.QUEUED, runs.STATUS.RUNNING] } }, 'teamId'] }, 'find');
    const counts = new Map();
    (rows || []).forEach((row) => counts.set(String(row.teamId), (counts.get(String(row.teamId)) || 0) + 1));
    return counts;
};

const LAST_JOB_NOTE_MAX = 200;

/* Each team's newest job, for AlianHub's web: what it was, how it stands and when. */
const lastJobsOf = async (companyId, teamIds) => {
    if (!teamIds.length) return new Map();
    const rows = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.AGENT_RUNS,
        data: [[
            { $match: { teamId: { $in: teamIds } } },
            { $sort: { startedAt: -1 } },
            { $group: { _id: '$teamId', runId: { $first: '$_id' }, status: { $first: '$status' }, actions: { $first: '$actions' }, taskId: { $first: '$taskId' }, startedAt: { $first: '$startedAt' }, finishedAt: { $first: '$finishedAt' } } },
        ]],
    }, 'aggregate').catch(() => []);
    const { taskOf, noteOf, textOf } = require('./computerRuns');
    return new Map(await Promise.all((rows || []).map(async (row) => {
        const task = row.taskId ? await taskOf(companyId, row.taskId) : null;
        return [String(row._id), {
            _id: String(row.runId), status: row.status || '', note: textOf(noteOf({ actions: row.actions }), LAST_JOB_NOTE_MAX),
            task: task ? { _id: task._id, key: task.key, name: task.name } : null, at: row.finishedAt || row.startedAt || null,
        }];
    })));
};

const viewsOf = async (companyId, teams) => {
    const teamIds = teams.map((team) => String(team._id));
    const [agents, jobs, lastJobs, library] = await Promise.all([
        agentsById(companyId, teams.flatMap((team) => [team.leadId, ...(team.helperIds || [])])),
        openJobsOf(companyId, teamIds),
        lastJobsOf(companyId, teamIds),
        teams.length ? abilities.libraryOf(companyId) : new Map(),
    ]);
    return teams.map((team) => {
        const members = [memberOf(agents.get(String(team.leadId)), team.leadId, 'lead', library), ...(team.helperIds || []).map((id) => memberOf(agents.get(String(id)), id, 'helper', library))];
        return {
            _id: String(team._id), name: team.name, description: team.description || '', ownerId: String(team.ownerId), leadId: String(team.leadId), helperIds: (team.helperIds || []).map(String),
            folderName: team.folderName || '', visibility: team.visibility || VISIBILITY.OWNER, createdAt: team.createdAt || null, updatedAt: team.updatedAt || null,
            agents: members, waitingForAdmin: members.some((member) => member.heldBack === require('./computerAgents').HELD_BACK.NOT_APPROVED), openJobs: jobs.get(String(team._id)) || 0,
            lastJob: lastJobs.get(String(team._id)) || null,
        };
    });
};

const viewOf = async (companyId, team) => (await viewsOf(companyId, [team]))[0];

const ownTeam = async (companyId, ownerId, teamId) => (isId(teamId) ? teamQuery(companyId, [{ _id: oid(teamId), ownerId: String(ownerId), ...LIVE }], 'findOne') : null);

const list = async (companyId, { ownerId }) => ({
    teams: await viewsOf(companyId, (await teamQuery(companyId, [{ ownerId: String(ownerId), ...LIVE }, {}, { sort: { createdAt: 1 } }], 'find')) || []),
});

const refOf = (value) => String(value == null ? '' : value);
const isNewRef = (ref) => ref.startsWith(NEW_REF);

/* The shape of lead and helpers, before any agent is read: one lead, one to five helpers, nobody twice. */
const shapeOf = (leadId, helperIds) => {
    const lead = refOf(leadId);
    if (!lead || (!isNewRef(lead) && !isId(lead))) return { error: REFUSAL.LEAD, code: 'lead' };
    if (!Array.isArray(helperIds)) return { error: REFUSAL.HELPERS, code: 'helpers' };
    const helpers = helperIds.map(refOf);
    const unique = new Set(helpers.map((ref) => ref.toLowerCase()));
    if (helpers.length < HELPERS.MIN || helpers.length > HELPERS.MAX || unique.size !== helpers.length || unique.has(lead.toLowerCase())
        || helpers.some((ref) => !isNewRef(ref) && !isId(ref))) return { error: REFUSAL.HELPERS, code: 'helpers' };
    return { lead, helpers };
};

const newAgentsOf = (given) => {
    if (given === undefined || given === null) return { entries: new Map() };
    if (!Array.isArray(given) || given.length > NEW_AGENTS_MAX) return { error: REFUSAL.NEW_AGENTS };
    const entries = new Map();
    for (const entry of given) {
        const key = String((entry && entry.key) || '');
        const name = String((entry && entry.name) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!NEW_KEY.test(key) || !name || entries.has(key)) return { error: REFUSAL.NEW_AGENTS };
        let playbookRole = '';
        try {
            playbookRole = require('./agentRole').roleOf(entry.role === undefined ? null : entry.role);
        } catch {
            return { error: REFUSAL.ROLE, code: 'role' };
        }
        const role = roleByKey(key);
        const fallback = playbookRole || !role ? '' : role.description;
        entries.set(key, { key, name, description: String((entry && entry.description) || fallback).slice(0, 1000), role: playbookRole });
    }
    return { entries };
};

const refusal = (error, status = 400, extra = {}) => ({ error, status, ...extra });

/* Every existing agent named must be one the person may put in a team. The lead must be their own: it takes the team's
 * jobs, and an agent on a computer takes work from its owner alone. */
const checkExisting = async (companyId, ownerId, [lead, ...helpers]) => {
    const ids = [lead, ...helpers].filter((ref) => !isNewRef(ref));
    if (!ids.length) return null;
    const usable = new Map((await usableAgents(companyId, ownerId)).map((agent) => [String(agent._id), agent]));
    const bad = ids.find((id) => !usable.has(String(id)));
    if (bad) return refusal(REFUSAL.MEMBER, 400, { code: 'member', agentId: String(bad) });
    const leads = isNewRef(lead) || runs.takesWorkFrom(usable.get(String(lead)), ownerId);
    return leads ? null : refusal(REFUSAL.LEAD, 400, { code: 'lead', agentId: String(lead) });
};

/*
 * A ready-made team's role skill is made the way team packs make it, from the company's own playbook text, so it needs
 * no approval. It is given only to a person AlianHub lets give a skill of its risk; one the company has switched off
 * stays off. Either way the agent is still made, playing its role.
 */
const roleSkillOf = async (companyId, role, { actorId, riskCap }) => {
    const packAgents = require('../AssignmentRules/dispatcher/packAgents');
    const skillRecord = require('./skillRecord');
    const { riskOf } = require('./skills/validateSkill');
    const { riskWithin } = require('../../Config/aiRights');
    try {
        const input = await packAgents.skillInputFor(companyId, role);
        if (input && riskWithin(riskCap, riskOf((input.emit || []).map((one) => one.action)))) await skillRecord.createSkill(companyId, input, { createdBy: String(actorId) });
    } catch (error) {
        require('../../Config/loggerConfig').warn(`the skill for the role ${role.slug} was not made: ${error.message}`);
    }
    const key = packAgents.skillKeyOf(role);
    const skill = await skillRecord.getSkill(companyId, key);
    return skill && riskWithin(riskCap, skill.risk || riskOf(skill.emits || [])) ? { key, name: role.name, enabled: true } : null;
};

/* An agent made for a role plays it, says what it does in the role's own words, and has the role's skill. */
const roleFieldsOf = async (companyId, entry, giver) => {
    const [blueprint, slug] = entry.role.split('/');
    const role = await require('./rolePlaybookOverrides').findFor(companyId, blueprint, slug);
    const skill = await roleSkillOf(companyId, require('./rolePlaybooks').find(blueprint, slug), giver);
    return { role: entry.role, description: entry.description || readyTeams.descriptionOf(role), ...(skill ? { skills: [skill] } : {}) };
};

/* New agents go through the one path every agent is made by (POST /api/v2/agents), so an agent a member makes waits
 * for an Owner or an Admin as any other does. They start at the most careful level: every change asks first. */
const createAgent = async (companyId, req, entry, giver) => {
    const answer = { code: 200, body: null };
    const res = { status(code) { answer.code = code; return res; }, send(body) { answer.body = body; return res; }, json(body) { answer.body = body; return res; } };
    const body = { name: entry.name, description: entry.description, runsOn: runs.RUNS_ON.COMPUTER, autonomy: MOST_CAREFUL_AUTONOMY, ...(entry.role ? await roleFieldsOf(companyId, entry, giver) : {}) };
    // Built on the request, not copied from it: Express reads the headers and the ip from its prototype.
    await require('./controller').createAgent(Object.assign(Object.create(req), { body, params: {}, query: {} }), res);
    if (answer.code !== 200 || !answer.body || !answer.body.status) return refusal((answer.body && answer.body.statusText) || 'The new agent could not be made.', answer.code === 200 ? 400 : answer.code, { code: 'new_agent', key: entry.key });
    return { agent: answer.body.data };
};

const giverOf = async (companyId, req) => {
    const { callerOf, agentRightsOf } = require('./access');
    const rights = await agentRightsOf(companyId, await callerOf(req, companyId));
    return { actorId: String(req.uid), riskCap: rights.skillRisk, mayBuild: rights.build };
};

const createNewAgents = async (companyId, req, refs, entries) => {
    const made = new Map();
    const keys = [...new Set(refs.filter(isNewRef).map((ref) => ref.slice(NEW_REF.length)))];
    if (!keys.length) return { made };
    const giver = await giverOf(companyId, req);
    if (!giver.mayBuild) return refusal(require('./access').REFUSAL.BUILD, 403, { code: 'new_agent', key: keys[0], made: [] });
    for (const key of keys) {
        // eslint-disable-next-line no-await-in-loop
        const out = await createAgent(companyId, req, entries.get(key), giver);
        if (out.error) return { ...out, made: [...made.values()].map(String) };
        made.set(key, String(out.agent._id));
    }
    return { made };
};

const membersOf = async (companyId, req, ownerId, { leadId, helperIds, newAgents }) => {
    const shape = shapeOf(leadId, helperIds);
    if (shape.error) return refusal(shape.error, 400, { code: shape.code });
    const fresh = newAgentsOf(newAgents);
    if (fresh.error) return refusal(fresh.error, 400, { code: fresh.code || 'new_agents' });
    const refs = [shape.lead, ...shape.helpers];
    if (refs.some((ref) => isNewRef(ref) && !fresh.entries.has(ref.slice(NEW_REF.length)))) return refusal(REFUSAL.NEW_REF, 400, { code: 'new_ref' });
    const bad = await checkExisting(companyId, ownerId, refs);
    if (bad) return bad;
    const created = await createNewAgents(companyId, req, refs, fresh.entries);
    if (created.error) return created;
    const idOf = (ref) => (isNewRef(ref) ? created.made.get(ref.slice(NEW_REF.length)) : String(ref));
    return { leadId: idOf(shape.lead), helperIds: shape.helpers.map(idOf), newAgentIds: [...created.made.values()] };
};

const create = async (companyId, { req, ownerId, body = {} }) => {
    const name = nameOf(body.name);
    if (!name) return refusal(REFUSAL.NAME, 400, { code: 'name' });
    const about = descriptionOf(body.description);
    if (about.error) return refusal(about.error, 400, { code: 'description' });
    const folder = folderOf(body.folderName);
    if (folder.error) return refusal(folder.error, 400, { code: 'folder' });
    const members = await membersOf(companyId, req, ownerId, body);
    if (members.error) return members;
    const saved = await teamQuery(companyId, {
        ownerId: String(ownerId), name, ...(about.description ? { description: about.description } : {}), leadId: members.leadId, helperIds: members.helperIds,
        folderName: folder.folderName || folderFromName(name), visibility: VISIBILITY.OWNER,
    }, 'save');
    tellOwner(companyId, ownerId, saved._id);
    return { team: await viewOf(companyId, saved), newAgentIds: members.newAgentIds };
};

const update = async (companyId, { req, ownerId, teamId, body = {} }) => {
    const team = await ownTeam(companyId, ownerId, teamId);
    if (!team) return refusal(REFUSAL.NOT_FOUND, 404);
    const set = {};
    if (body.name !== undefined) {
        set.name = nameOf(body.name);
        if (!set.name) return refusal(REFUSAL.NAME, 400, { code: 'name' });
    }
    if (body.description !== undefined) {
        const about = descriptionOf(body.description);
        if (about.error) return refusal(about.error, 400, { code: 'description' });
        set.description = about.description;
    }
    if (body.folderName !== undefined) {
        const folder = folderOf(body.folderName);
        if (folder.error) return refusal(folder.error, 400, { code: 'folder' });
        set.folderName = folder.folderName || folderFromName(set.name || team.name);
    }
    let newAgentIds = [];
    if (body.leadId !== undefined || body.helperIds !== undefined) {
        const members = await membersOf(companyId, req, ownerId, {
            leadId: body.leadId !== undefined ? body.leadId : team.leadId,
            helperIds: body.helperIds !== undefined ? body.helperIds : team.helperIds,
            newAgents: body.newAgents,
        });
        if (members.error) return members;
        Object.assign(set, { leadId: members.leadId, helperIds: members.helperIds });
        newAgentIds = members.newAgentIds;
    }
    if (!Object.keys(set).length) return refusal(REFUSAL.NOTHING, 400, { code: 'nothing' });
    const updated = await teamQuery(companyId, [{ _id: team._id, ...LIVE }, { $set: set }, { returnDocument: 'after' }], 'findOneAndUpdate');
    if (!updated) return refusal(REFUSAL.NOT_FOUND, 404);
    tellOwner(companyId, ownerId, updated._id);
    return { team: await viewOf(companyId, updated), newAgentIds };
};

/* A job of the team already under way goes on; the team is no longer offered. */
const remove = async (companyId, { ownerId, teamId, now = new Date() }) => {
    const team = await ownTeam(companyId, ownerId, teamId);
    if (!team) return refusal(REFUSAL.NOT_FOUND, 404);
    const removed = await teamQuery(companyId, [{ _id: team._id, ...LIVE }, { $set: { deletedAt: now } }, { returnDocument: 'after' }], 'findOneAndUpdate');
    if (!removed) return refusal(REFUSAL.NOT_FOUND, 404);
    tellOwner(companyId, ownerId, removed._id);
    return { teamId: String(removed._id), deletedAt: removed.deletedAt };
};

/* What an agent is for, as the draft reads it: its name, what it says it does, and its role. */
const describes = (agent, role) => {
    const text = `${agent.name || ''} ${agent.description || ''} ${agent.role || ''}`.toLowerCase();
    return says(text, role.key) || says(text, role.name.toLowerCase()) || role.words.some((word) => says(text, word));
};

const suggestion = (agent, role, why) => (agent
    ? { ref: String(agent._id), agentId: String(agent._id), newKey: null, name: agent.name || '', description: agent.description || '', existing: true, why }
    : { ref: `${NEW_REF}${role.key}`, agentId: null, newKey: role.key, name: role.name, description: role.description, existing: false, why });

/* The person's own words, as far as the description holds, cut after a whole word. */
const descriptionFromWords = (words) => {
    const text = words.replace(/\s+/g, ' ').trim();
    if (text.length <= DESCRIPTION_MAX) return text;
    const cut = text.slice(0, DESCRIPTION_MAX - 1);
    return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).trim()}…`;
};

const teamNameOf = (words) => {
    const firstWords = words.replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
    const cut = firstWords.slice(0, NAME_MAX).trim();
    const name = cut.replace(/[\s.,;:!?…–—-]+$/, '') || cut;
    return name.charAt(0).toUpperCase() + name.slice(1);
};

/* A suggestion from the person's words by fixed rules, with no model: agents they name, then the roles their words
 * ask for, each filled by one of their agents that fits it or else by a new agent. Nothing is saved. */
const draft = async (companyId, { ownerId, words }) => {
    const text = String(words == null ? '' : words).trim();
    if (!text || text.length > WORDS_MAX) return refusal(REFUSAL.WORDS, 400, { code: 'words' });
    const lower = text.toLowerCase();
    const agents = await usableAgents(companyId, ownerId);
    const used = new Set();
    const take = (agent) => { used.add(String(agent._id)); return agent; };
    const named = agents.filter((agent) => String(agent.name || '').trim().length >= 3 && says(lower, String(agent.name).trim().toLowerCase()));
    const asked = ROLES.filter((role) => role.words.some((word) => says(lower, word)));
    const roles = asked.length ? asked : DEFAULT_ROLES.map(roleByKey);
    const leadRole = roles.find((role) => role.key === 'planner') || roles[0];
    const fill = (role, may = () => true) => {
        const free = (agent) => !used.has(String(agent._id)) && may(agent) && describes(agent, role);
        const fits = named.find(free) || agents.find(free);
        return fits ? suggestion(take(fits), role, 'fits') : suggestion(null, role, 'role');
    };
    const lead = fill(leadRole, (agent) => runs.takesWorkFrom(agent, ownerId));
    const helpers = roles.filter((role) => role !== leadRole).map((role) => fill(role));
    named.filter((agent) => !used.has(String(agent._id))).forEach((agent) => helpers.push(suggestion(take(agent), null, 'named')));
    if (!helpers.length) helpers.push(fill(roleByKey(leadRole.key === 'checker' ? 'writer' : 'checker')));
    const kept = helpers.slice(0, HELPERS.MAX);
    const name = teamNameOf(text);
    return {
        name, description: descriptionFromWords(text), folderName: folderFromName(name), lead, helpers: kept,
        newAgents: [lead, ...kept].filter((member) => !member.existing).map((member) => ({ key: member.newKey, name: member.name, description: member.description })),
    };
};

/* AlianHub's ready-made teams for New team, with the roles the person's own agents already play. */
const readyMade = async (companyId, { ownerId }) => {
    const [edited, agents] = await Promise.all([require('./rolePlaybookOverrides').forCompany(companyId), usableAgents(companyId, ownerId)]);
    return readyTeams.catalogue({ edited, agents: agents.filter((agent) => runs.takesWorkFrom(agent, ownerId)) });
};

/* The team a new run of `agent` works for: the one named, or else the oldest team it leads for its owner. */
const forRun = async (companyId, agent, teamId) => {
    if (!runs.onComputer(agent) || !agent.ownerId) return null;
    const filter = { leadId: String(agent._id), ownerId: String(agent.ownerId), ...LIVE };
    if (teamId) {
        if (!isId(teamId)) return null;
        filter._id = oid(teamId);
    }
    const rows = await teamQuery(companyId, [filter, {}, { sort: { createdAt: 1 }, limit: 1 }], 'find');
    const team = (rows || [])[0];
    return team ? { teamId: String(team._id), helperIds: (team.helperIds || []).map(String) } : null;
};

const basicsOfTeam = async (companyId, teamId) => {
    const team = isId(teamId) ? await teamQuery(companyId, [{ _id: oid(teamId) }, 'name folderName'], 'findOne') : null;
    return { name: team ? team.name : '', folderName: team && team.folderName ? team.folderName : '' };
};

const nameOfTeam = async (companyId, teamId) => (await basicsOfTeam(companyId, teamId)).name;

/* A job the person gives the team in the app: one run of the lead, with the words as its brief. */
const startJob = async (companyId, { ownerId, teamId, text, taskId }) => {
    const team = await ownTeam(companyId, ownerId, teamId);
    if (!team) return refusal(REFUSAL.NOT_FOUND, 404);
    const brief = String(text == null ? '' : text).trim();
    if (!brief || brief.length > WORDS_MAX) return refusal(REFUSAL.TEXT, 400, { code: 'text' });
    const view = await viewOf(companyId, team);
    if (view.waitingForAdmin) return refusal(REFUSAL.WAITING, 409, { code: agentApproval.AWAITING_APPROVAL });
    const lead = await runs.getAgent(companyId, team.leadId);
    if (!lead || !runs.onComputer(lead) || !audience.mayUse(lead, await audience.personOf(companyId, ownerId))) return refusal(REFUSAL.LEAD, 409, { code: 'lead' });
    const aiRights = require('../../Config/aiRights');
    if (!(await aiRights.mayUse(companyId, ownerId, aiRights.AI_RIGHT.AGENT_USE))) return refusal(aiRights.REFUSAL[aiRights.AI_RIGHT.AGENT_USE], 403);
    let task = null;
    if (taskId !== undefined && taskId !== null && taskId !== '') {
        const triggers = require('./triggers');
        task = await triggers.workTask(companyId, taskId);
        if (!task || !(await triggers.mayRunOn(companyId, ownerId, task))) return refusal('Task not found.', 404);
        if ((lead.projectIds || []).length && !lead.projectIds.map(String).includes(String(task.ProjectID))) return refusal('This team\'s lead is not scoped to that project.', 403);
    }
    const check = await runs.canStart(lead, { trigger: 'manual', companyId, projectId: task ? task.ProjectID : undefined, startedBy: ownerId });
    if (!check.ok) return refusal(check.reason, 409, check.code ? { code: check.code } : {});
    const { run, deduplicated } = await runs.start(companyId, {
        agent: lead, taskId: task ? String(task._id) : undefined, projectId: task ? task.ProjectID : undefined, skill: runs.skillSlugOf(lead),
        trigger: 'manual', startedBy: String(ownerId), note: brief, teamId: String(team._id),
    });
    return { run, deduplicated };
};

module.exports = { NOTE, HELPERS, ROLES, REFUSAL, VISIBILITY, DESCRIPTION_MAX, list, create, update, remove, draft, readyMade, forRun, nameOfTeam, basicsOfTeam, startJob, viewOf, ownTeam, usableAgents };
