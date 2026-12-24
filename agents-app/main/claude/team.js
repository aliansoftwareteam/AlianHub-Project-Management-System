const { MCP_SERVER, LEAD_PASS_ENV, TOOLS, TOOLS_WITHOUT_FILES } = require('./runner');
const { aboutLines, lessonLines, rulesFirst, leadInstructions } = require('./instructions');

const AT_ONCE = Object.freeze({ min: 1, max: 5, standard: 3 });
const HELPER_FILE_TOOLS = ['Read', 'Glob', 'Grep', 'Edit', 'Write'];
const RESERVED = new Set(['lead', 'general-purpose', 'explore', 'plan', 'statusline-setup', 'claude']);
const FILES_ON = 'on';
const FILES_OFF = 'off';

/* A pass's `files` is the agent's own choice held to the workspace's master limit. A job cannot stop to ask, so only "self" lets it open files. */
const filesOffFor = (pass) => typeof pass.files === 'string' && pass.files !== 'self';

const clampAtOnce = (value) => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return AT_ONCE.standard;
  return Math.min(AT_ONCE.max, Math.max(AT_ONCE.min, n));
};

/* Claude Code names a helper by its key, and the parser reports steps under it, so a key is a short, unique slug. */
const helperKey = (name, taken = new Set()) => {
  const base = String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'helper';
  let key = RESERVED.has(base) ? `${base}-helper` : base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}-${n}`;
  taken.add(key);
  return key;
};

const passEnvFor = (key) => `AH_PASS_${key.toUpperCase().replace(/-/g, '_')}`;
const serverFor = (key) => `ah_${key.replace(/-/g, '_')}`;

const serverEntry = (mcpUrl, envName) => ({ type: 'http', url: mcpUrl, headers: { Authorization: `Bearer \${${envName}}` } });

/*
 * The passes answer of POST /runs/:id/passes as a team: the lead, and each helper with its own key,
 * environment name and server name. Helpers the server left out (switched off, paused…) have no pass and are not offered.
 */
const planTeam = ({ passes = [], left = [] } = {}) => {
  const list = Array.isArray(passes) ? passes.filter((p) => p && p.token) : [];
  const lead = list.find((p) => p.role === 'lead') || list[0] || null;
  const taken = new Set();
  const helpers = list.filter((p) => p !== lead && p.role === 'helper').map((p) => {
    const key = helperKey(p.name, taken);
    return { key, agentId: String(p.agentId || ''), name: String(p.name || key), envName: passEnvFor(key), server: serverFor(key), token: p.token, about: p.about || null, filesOff: filesOffFor(p) };
  });
  return {
    lead: lead ? { agentId: String(lead.agentId || ''), name: String(lead.name || ''), token: lead.token, about: lead.about || null, filesOff: filesOffFor(lead) } : null,
    helpers,
    left: Array.isArray(left) ? left.map((l) => ({ agentId: String(l.agentId || ''), heldBack: l.heldBack || null })) : [],
  };
};

const helperPrompt = (helper, lessons = [], rules = '') => {
  const lines = [
    ...rulesFirst(rules),
    `You are "${helper.name}", a helper in an AlianHub team, working on this person's computer.`,
    'Do only the part of the job the lead gives you, then answer the lead in a few plain lines. Never mention tool names, ids or folders unless asked.',
    helper.filesOff
      ? `Use only your own AlianHub tools (their names start with mcp__${helper.server}__). You may not open or change files on this computer, so if your part needs them, tell the lead.`
      : `Use only your own AlianHub tools (their names start with mcp__${helper.server}__) and the files in the current folder.`,
  ];
  const about = aboutLines(helper.about);
  if (about.length) lines.push('', ...about);
  const taught = lessonLines(lessons);
  if (taught.length) lines.push('', ...taught);
  return lines.join('\n');
};

/* The `--agents` value. It names each pass only as ${AH_PASS_…}; Claude Code reads the pass from its own environment. */
const helperAgents = (team, mcpUrl, { model = null, lessons = [], rules = '' } = {}) => Object.fromEntries((team.helpers || []).map((helper) => {
  const others = team.helpers.filter((h) => h !== helper).map((h) => `mcp__${h.server}`);
  const definition = {
    description: `${helper.name}: a helper in this team. Give it one clear part of the job.`,
    prompt: helperPrompt(helper, lessons, rules),
    tools: helper.filesOff ? [`mcp__${helper.server}`] : [...HELPER_FILE_TOOLS, `mcp__${helper.server}`],
    disallowedTools: ['Agent', 'Task', `mcp__${MCP_SERVER}`, ...others, ...(helper.filesOff ? HELPER_FILE_TOOLS : [])],
    mcpServers: [{ [helper.server]: serverEntry(mcpUrl, helper.envName) }],
  };
  if (model) definition.model = model;
  return [helper.key, definition];
}));

const helperPasses = (team) => Object.fromEntries((team.helpers || []).map((h) => [h.envName, h.token]));

const leadLines = (team, atOnce) => {
  if (!team.helpers.length) return ['You have no helpers for this job, so do it yourself.'];
  return [
    `You lead a team. Your helpers: ${team.helpers.map((h) => `"${h.key}" (${h.name})`).join(', ')}.`,
    'Give each helper its part with the Agent tool, naming the helper as subagent_type. Each helper has its own AlianHub rights, which may be fewer than yours.',
    `Never have more than ${clampAtOnce(atOnce)} helper${clampAtOnce(atOnce) === 1 ? '' : 's'} at work at the same time.`,
    'If a helper fails twice, go on without it and say so in your answer.',
  ];
};

/* Who may open files, for the fence: each helper by its key, and "" for the lead, whom Claude Code's own helpers follow. */
const filesFor = (team) => Object.fromEntries([
  ['', team.lead && !team.lead.filesOff ? FILES_ON : FILES_OFF],
  ...team.helpers.map((h) => [h.key, h.filesOff ? FILES_OFF : FILES_ON]),
]);

/* What a team job's app side needs from Node: the arguments for runner.startJob, with no pass in any argument. */
const teamJobOptions = ({ team, mcpUrl, model = null, lessons = [], rules = '' }) => {
  const files = filesFor(team);
  return {
    pass: team.lead ? team.lead.token : null,
    instructions: leadInstructions(team.lead && team.lead.about, rules),
    agents: team.helpers.length ? helperAgents(team, mcpUrl, { model, lessons, rules }) : null,
    helperPasses: helperPasses(team),
    helperServers: team.helpers.map((h) => h.server),
    files,
    tools: Object.values(files).includes(FILES_ON) ? TOOLS : TOOLS_WITHOUT_FILES,
  };
};

/* Steps arrive under the lead or a helper's key; the screen shows them by agent. */
const rosterOf = (team) => [
  ...(team.lead ? [{ key: 'lead', agentId: team.lead.agentId, name: team.lead.name, role: 'lead' }] : []),
  ...team.helpers.map((h) => ({ key: h.key, agentId: h.agentId, name: h.name, role: 'helper' })),
];

module.exports = { AT_ONCE, LEAD_PASS_ENV, FILES_ON, FILES_OFF, clampAtOnce, helperKey, passEnvFor, serverFor, planTeam, helperPrompt, helperAgents, helperPasses, leadLines, filesFor, teamJobOptions, rosterOf };
