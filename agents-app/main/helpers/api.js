const { OBJECT_ID } = require('../../renderer/shared');
const { catalogueOf } = require('./readyTeams');

const REQUEST_TIMEOUT_MS = 15000;
const REDIRECTS = new Set([301, 302, 307, 308]);
const REDIRECTS_MAX = 3;

/* The session JWT's audience lists the workspaces (companies) the person belongs to; the server
 * checks every request's companyid header against it. Read without verifying: the server does that. */
const companyIdsFromToken = (token) => {
  try {
    const payload = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
    const aud = Array.isArray(payload.aud) ? payload.aud.join(',') : String(payload.aud || '');
    return aud.split(',').map((id) => id.trim()).filter((id) => OBJECT_ID.test(id));
  } catch {
    return [];
  }
};

/* AlianHub answers 403 with isLogout to a person who no longer belongs to the workspace. */
const outcomeOf = ({ status, body }) => {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 410) return 'removed';
  if (status === 401 || (status === 403 && body && body.isLogout)) return 'signedOut';
  return 'failed';
};

/* AlianHub has not heard what ended like this, so the sender keeps it and sends it again. */
const KEEP_FOR_RETRY = new Set(['failed', 'signedOut']);

const runOutcome = (res) => {
  if (res.outcome === 'signedOut') return 'signedOut';
  if (res.status === 409) return 'taken';
  if (res.status === 403) return 'refused';
  if (res.status === 404) return 'gone';
  if (res.status === 400 || res.status === 422) return 'refused';
  return res.outcome;
};

const createApi = ({ fetchImpl = fetch, secrets, workspace }) => {
  /* A request carries the person's tokens, so a redirect is followed only within the same server. */
  const fetchThere = async (address, request, redirects = REDIRECTS_MAX) => {
    const response = await fetchImpl(address, { ...request, redirect: 'manual' });
    const location = redirects > 0 && REDIRECTS.has(response.status) ? response.headers.get('location') : null;
    const next = location ? new URL(location, address) : null;
    return next && next.origin === new URL(address).origin ? fetchThere(next.href, request, redirects - 1) : response;
  };

  const send = async (method, path, { headers = {}, body } = {}) => {
    let response;
    try {
      response = await fetchThere(`${workspace()}${path}`, {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      return { status: 0, body: null };
    }
    let parsed = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    return { status: response.status, body: parsed };
  };

  const exchangeCode = async ({ code, userId, verifier }) => {
    const res = await send('POST', '/api/v1/auth/loginAuthTracker', { body: { code, userId, codeVerifier: verifier } });
    const session = res.body;
    if (res.status !== 200 || !session || !session.accessToken || !session.refreshToken) return { ok: false };
    const stored = secrets.setSession({ accessToken: session.accessToken, refreshToken: session.refreshToken, userId: session.uid });
    return { ok: true, userId: String(session.uid || ''), persisted: stored.persisted };
  };

  /* The server rotates the refresh token on every use, so the new one replaces the stored one. */
  const renew = async () => {
    const refreshToken = secrets.refreshToken();
    if (!refreshToken) return { ok: false, signOut: true };
    const res = await send('POST', '/api/v2/generateToken', { headers: { 'refresh-token': refreshToken }, body: { uid: secrets.userId() } });
    /* The person signed out meanwhile: new tokens would sign them in again. */
    if (secrets.refreshToken() !== refreshToken) return { ok: false, signOut: false };
    if (res.status === 200 && res.body && res.body.token) {
      secrets.setSession({ accessToken: res.body.token, refreshToken: res.body.refreshToken || refreshToken, userId: secrets.userId() });
      return { ok: true };
    }
    const signOut = res.status !== 0 && (Boolean(res.body && res.body.isLogout) || res.status === 400 || res.status === 401);
    return { ok: false, signOut };
  };

  let renewing = null;

  /* Calls at the same time share one renewal: the server turns a second one with the same token away. */
  const refresh = () => {
    if (!renewing) renewing = renew().finally(() => { renewing = null; });
    return renewing;
  };

  const authorised = async (method, path, body) => {
    const attempt = () => {
      const token = secrets.accessToken();
      const [companyId] = companyIdsFromToken(token);
      const headers = { Authorization: `Bearer ${token}` };
      if (companyId) headers.companyid = companyId;
      return send(method, path, { headers, body });
    };
    if (!secrets.accessToken()) {
      const refreshed = await refresh();
      if (!refreshed.ok) return { status: refreshed.signOut ? 401 : 0, body: null, outcome: refreshed.signOut ? 'signedOut' : 'failed' };
    }
    let res = await attempt();
    if (res.status === 401) {
      const refreshed = await refresh();
      if (!refreshed.ok) return { ...res, outcome: refreshed.signOut ? 'signedOut' : 'failed' };
      res = await attempt();
    }
    return { ...res, outcome: outcomeOf(res) };
  };

  const registerComputer = async ({ installId, name, appVersion }) => {
    const res = await authorised('POST', '/api/v2/agents/computers', { installId, name, appVersion });
    const computer = res.outcome === 'ok' && res.body && res.body.data && res.body.data.computer;
    return { outcome: res.outcome === 'ok' && !(computer && computer._id) ? 'failed' : res.outcome, computer: computer || null };
  };

  const sendAlive = async (computerId, appVersion) => {
    const res = await authorised('POST', `/api/v2/agents/computers/${encodeURIComponent(computerId)}/alive`, { appVersion });
    return { outcome: res.status === 404 ? 'unknown' : res.outcome };
  };

  /* Ends the session on the server too, so the refresh token is dead even if a copy exists. */
  const logout = () => authorised('POST', '/api/v2/logout', {}).catch(() => null);

  const renameComputer = async (computerId, name) => {
    const res = await authorised('PATCH', `/api/v2/agents/computers/${encodeURIComponent(computerId)}`, { name });
    const computer = res.body && res.body.data && (res.body.data.computer || res.body.data);
    return { outcome: runOutcome(res), name: (computer && computer.name) || name };
  };

  const runPath = (runId, rest) => `/api/v2/agents/runs/${encodeURIComponent(runId)}/${rest}`;

  const waitingRuns = async (computerId) => {
    const res = await authorised('GET', `/api/v2/agents/runs/waiting?computerId=${encodeURIComponent(computerId)}`);
    const data = res.body && res.body.data;
    const runs = Array.isArray(data) ? data : (data && Array.isArray(data.runs) ? data.runs : []);
    return { outcome: res.outcome, held: (data && data.held) || null, runs };
  };

  const takeRun = async (runId, computerId) => {
    const res = await authorised('POST', runPath(runId, 'take'), { computerId });
    const data = (res.body && res.body.data) || {};
    const code = (res.body && res.body.code) || null;
    return { outcome: runOutcome(res), code, run: data.run || (data._id ? data : null), takenBy: data.takenBy || (res.body && res.body.takenBy) || null };
  };

  /* The passes stay in memory: the caller hands them to Claude Code's environment and drops them. */
  const getPasses = async (runId, computerId) => {
    const res = await authorised('POST', runPath(runId, 'passes'), { computerId });
    const data = (res.body && res.body.data) || {};
    const passes = Array.isArray(data.passes) ? data.passes : [data.pass || data].filter((p) => p && p.token);
    const lead = passes.find((p) => p.role === 'lead') || passes[0] || null;
    return { outcome: runOutcome(res), lead, passes, left: Array.isArray(data.left) ? data.left : [], mcpUrl: data.mcpUrl || (lead && lead.mcpUrl) || null, rules: typeof data.rules === 'string' ? data.rules : '' };
  };

  const reportState = async (runId, computerId, { state, reason, result, resumeAt } = {}) => {
    const body = { computerId, state };
    if (reason) body.reason = reason;
    if (result !== undefined) body.result = result;
    if (resumeAt) body.resumeAt = new Date(resumeAt).toISOString();
    const res = await authorised('POST', runPath(runId, 'state'), body);
    return { outcome: runOutcome(res), run: (res.body && res.body.data && (res.body.data.run || res.body.data)) || null };
  };

  const dataOf = (res) => (res.body && res.body.data) || {};

  const agentsOnComputer = async (computerId) => {
    const res = await authorised('GET', `/api/v2/agents/on-computer?computerId=${encodeURIComponent(computerId)}`);
    const { agents } = dataOf(res);
    return { outcome: runOutcome(res), agents: Array.isArray(agents) ? agents : [] };
  };

  const switchAgent = async (computerId, agentId, on) => {
    const res = await authorised('PUT', `/api/v2/agents/computers/${encodeURIComponent(computerId)}/agents/${encodeURIComponent(agentId)}`, { on: on === true });
    return { outcome: runOutcome(res), agent: dataOf(res).agent || null };
  };

  const choicesPath = (agentId) => `/api/v2/agents/${encodeURIComponent(agentId)}/choices`;

  const getChoices = async (agentId) => {
    const res = await authorised('GET', choicesPath(agentId));
    return { outcome: runOutcome(res), choices: res.outcome === 'ok' ? dataOf(res) : null };
  };

  /* `{ choices: { kind: choice } }` or `{ askAll: true }`; the server refuses a locked kind. */
  const saveChoices = async (agentId, body) => {
    const res = await authorised('PUT', choicesPath(agentId), body);
    return { outcome: runOutcome(res), choices: res.outcome === 'ok' ? dataOf(res) : null };
  };

  /* A person's stop, the same as Stop in AlianHub: the run ends as stopped and its passes end. */
  const stopRun = async (runId) => {
    const res = await authorised('POST', `/api/v2/agents/runs/${encodeURIComponent(runId)}/stop`, {});
    return { outcome: runOutcome(res) };
  };

  const teamAnswer = (res) => ({ outcome: runOutcome(res), status: res.status, code: (res.body && res.body.code) || null, data: dataOf(res) });

  const listSkills = async () => {
    const res = await authorised('GET', '/api/v2/agents/skills');
    const skills = res.body && res.body.data;
    const rights = (res.body && res.body.rights) || {};
    return { outcome: runOutcome(res), skills: Array.isArray(skills) ? skills : [], rights: { write: rights.write === true, changeAny: rights.changeAny === true } };
  };

  /* AlianHub's own skill routes, so its rules decide: a skill, or a change to one, by anyone but an owner or admin waits for one of them. */
  const skillAnswer = (res) => {
    const answer = res.body || {};
    const data = answer.data || {};
    const saved = res.outcome === 'ok' && answer.status !== false;
    const errors = !saved && Array.isArray(data.errors) ? data.errors : [];
    return {
      outcome: runOutcome(res), status: res.status, code: answer.code || null,
      skill: saved && typeof data.key === 'string' ? { key: data.key, name: String(data.name || data.key) } : null,
      waits: saved && Boolean((data.approval && data.approval.state === 'pending') || data.pendingChange),
      errors: errors.filter((error) => error && typeof error.field === 'string')
        .map((error) => ({ field: error.field, code: String(error.code || ''), ...(Number.isFinite(error.max) ? { max: error.max } : {}) })),
    };
  };

  const createSkill = async (body) => skillAnswer(await authorised('POST', '/api/v2/agents/skills', { form: 'words', ...body }));

  const updateSkill = async (key, body) => skillAnswer(await authorised('PUT', `/api/v2/agents/skills/${encodeURIComponent(key)}`, body));

  const retireSkill = async (key) => ({ ...skillAnswer(await authorised('DELETE', `/api/v2/agents/skills/${encodeURIComponent(key)}`)), waits: false });

  /* AlianHub's own agent edit, so its rules decide; a change it holds for an owner or admin comes back as pendingRevision. */
  const updateAgent = async (agentId, body) => {
    const res = await authorised('PUT', `/api/v2/agents/${encodeURIComponent(agentId)}`, body);
    const answer = res.body || {};
    const data = answer.data || {};
    const refused = !answer.status;
    return {
      outcome: runOutcome(res), status: res.status, code: answer.code || null,
      pendingRevision: answer.pendingRevision === undefined || answer.pendingRevision === null ? null : Number(answer.pendingRevision),
      waitsForApproval: !refused && Boolean(data.approval && ['pending', 'declined'].includes(data.approval.state)),
      refusedSkills: refused && Array.isArray(data.skills) ? data.skills.map((skill) => String((skill && skill.name) || '')).filter(Boolean) : [],
      skillsCantRun: refused && Array.isArray(data.errors) && data.errors.length > 0,
    };
  };

  const updateTeam = async (teamId, body) => teamAnswer(await authorised('PUT', `/api/v2/agents/teams/${encodeURIComponent(teamId)}`, body));

  const listTeams = async () => {
    const res = await authorised('GET', '/api/v2/agents/teams');
    const { teams } = dataOf(res);
    return { outcome: runOutcome(res), teams: Array.isArray(teams) ? teams : [] };
  };

  /* A suggestion only: the server saves nothing for it. */
  const draftTeam = async (words) => teamAnswer(await authorised('POST', '/api/v2/agents/teams/draft', { words }));

  const readyMadeTeams = async () => {
    const res = await authorised('GET', '/api/v2/agents/teams/ready-made');
    return { outcome: runOutcome(res), ...catalogueOf(dataOf(res)) };
  };

  const saveTeam = async (body) => teamAnswer(await authorised('POST', '/api/v2/agents/teams', body));

  const giveTeamJob = async (teamId, text) => teamAnswer(await authorised('POST', `/api/v2/agents/teams/${encodeURIComponent(teamId)}/jobs`, { text }));

  const listQuestions = async (computerId) => {
    const res = await authorised('GET', `/api/v2/agents/questions?computerId=${encodeURIComponent(computerId)}`);
    const { questions } = dataOf(res);
    return { outcome: runOutcome(res), questions: Array.isArray(questions) ? questions : [] };
  };

  const proposalPath = (proposalId, rest) => `/api/v2/agents/proposals/${encodeURIComponent(proposalId)}/${rest}`;

  /* The Inbox's own routes. 409 means it was answered, changed or closed elsewhere. */
  const answerProposal = async (proposalId, yes) => {
    const res = await authorised('POST', proposalPath(proposalId, yes ? 'approve' : 'decline'), {});
    return { outcome: runOutcome(res), code: (res.body && res.body.code) || null };
  };

  const changeProposal = async (proposalId, words) => {
    const res = await authorised('POST', proposalPath(proposalId, 'change'), { words });
    return { outcome: runOutcome(res), code: (res.body && res.body.code) || null, data: dataOf(res) };
  };

  const postTalk = async (runId, { from, agentId, text, computerId }) => {
    const body = { from, text };
    if (agentId) body.agentId = agentId;
    if (computerId) body.computerId = computerId;
    const res = await authorised('POST', runPath(runId, 'talk'), body);
    return { outcome: runOutcome(res), turn: dataOf(res).turn || null };
  };

  /* A free helper's own talk: the server answers with a run already taken by this PC, then getPasses gives its pass. */
  const startTalk = async (agentId, computerId, text) => {
    const res = await authorised('POST', `/api/v2/agents/${encodeURIComponent(agentId)}/talks`, { computerId, text });
    const data = dataOf(res);
    return { outcome: runOutcome(res), code: (res.body && res.body.code) || null, run: data.run || null, agent: data.agent || null };
  };

  const listApps = async () => {
    const res = await authorised('GET', '/api/v2/agents/apps');
    const data = dataOf(res);
    return { outcome: runOutcome(res), agents: Array.isArray(data.agents) ? data.agents : [], apps: Array.isArray(data.apps) ? data.apps : [] };
  };

  const switchApp = async (agentId, appKey, on, reads = false) => {
    const res = await authorised('PUT', `/api/v2/agents/${encodeURIComponent(agentId)}/apps/${encodeURIComponent(appKey)}`, { on: on === true, ...(reads === true ? { reads: true } : {}) });
    const data = dataOf(res);
    return { outcome: runOutcome(res), code: (res.body && res.body.code) || null, app: data.app || null, waiting: data.waiting === true };
  };

  /* Answers `job` only for a run on a computer whose agent the caller owns. */
  const runDetail = async (runId) => {
    const res = await authorised('GET', `/api/v2/agents/runs/${encodeURIComponent(runId)}`);
    const data = dataOf(res);
    return { outcome: runOutcome(res), run: data.run || null, job: data.job || null };
  };

  const listLessons = async (projectId) => {
    const res = await authorised('GET', `/api/v2/agents/lessons?projectId=${encodeURIComponent(projectId)}`);
    const { lessons } = dataOf(res);
    return { outcome: runOutcome(res), lessons: Array.isArray(lessons) ? lessons : [] };
  };

  const addLesson = async (body) => {
    const res = await authorised('POST', '/api/v2/agents/lessons', body);
    return { outcome: runOutcome(res), status: res.status, code: (res.body && res.body.code) || null, lesson: dataOf(res).lesson || null };
  };

  const deleteLesson = async (lessonId) => {
    const res = await authorised('DELETE', `/api/v2/agents/lessons/${encodeURIComponent(lessonId)}`);
    return { outcome: runOutcome(res) };
  };

  const agentDays = async (days = 7) => {
    const res = await authorised('GET', `/api/v2/agents/days?days=${encodeURIComponent(days)}`);
    const data = dataOf(res);
    return { outcome: runOutcome(res), days: res.outcome === 'ok' ? data : null };
  };

  const rulesOf = (data) => ({
    words: typeof data.words === 'string' ? data.words : '',
    limits: data.limits && typeof data.limits === 'object' && !Array.isArray(data.limits) ? data.limits : {},
    updatedBy: data.updatedBy && typeof data.updatedBy.name === 'string' && data.updatedBy.name ? { name: data.updatedBy.name } : null,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
    text: typeof data.text === 'string' ? data.text : '',
    mayChange: data.mayChange === true,
  });

  const masterRules = async () => {
    const res = await authorised('GET', '/api/v2/agents/master-rules');
    return { outcome: runOutcome(res), rules: res.outcome === 'ok' ? rulesOf(dataOf(res)) : null };
  };

  const saveMasterRules = async (body) => {
    const res = await authorised('PUT', '/api/v2/agents/master-rules', body);
    return { outcome: runOutcome(res), status: res.status, code: (res.body && res.body.code) || null, rules: res.outcome === 'ok' ? rulesOf(dataOf(res)) : null };
  };

  const identity = () => ({ companyId: companyIdsFromToken(secrets.accessToken())[0] || null, userId: secrets.userId() });

  return { exchangeCode, refresh, registerComputer, sendAlive, logout, renameComputer, waitingRuns, takeRun, getPasses, reportState, agentsOnComputer, switchAgent, getChoices, saveChoices, stopRun, listSkills, createSkill, updateSkill, retireSkill, updateAgent, updateTeam, listTeams, draftTeam, readyMadeTeams, saveTeam, giveTeamJob, listQuestions, answerProposal, changeProposal, postTalk, startTalk, listApps, switchApp, runDetail, listLessons, addLesson, deleteLesson, agentDays, masterRules, saveMasterRules, identity };
};

module.exports = { KEEP_FOR_RETRY, companyIdsFromToken, createApi };
