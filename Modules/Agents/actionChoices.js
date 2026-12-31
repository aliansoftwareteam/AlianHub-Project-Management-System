const registry = require('./registry');
const registryGroups = require('./registryGroups');
const connectorTools = require('../Connectors/tools');

// What a person lets one of their agents do, kind by kind (PRD F12). A choice only narrows: "self" leaves the agent to
// today's rules (policy.decide, the registry, the person's own rights), "ask" files the change for a yes, "never" refuses.
// Until its owner chooses, an agent on a PC has the careful starting choices (PRD 7.3), and an agent on AlianHub's server
// has none: today's rules alone decide for it, its autonomy level among them.

const KIND = Object.freeze({
    READ: 'read', FILES: 'files', READ_APPS: 'read_apps', COMMENT: 'comment', DRAFT: 'draft', TASKS: 'tasks', SEND: 'send', DELETE: 'delete',
});
const KINDS = Object.freeze(Object.values(KIND));
const CHOICE = Object.freeze({ SELF: 'self', ASK: 'ask', NEVER: 'never' });
const CHOICES = Object.freeze(Object.values(CHOICE));
const STRICTNESS = Object.freeze({ [CHOICE.SELF]: 0, [CHOICE.ASK]: 1, [CHOICE.NEVER]: 2 });
const READ_KINDS = Object.freeze([KIND.READ, KIND.FILES, KIND.READ_APPS]);

const LOCK = Object.freeze({ SEND: 'only_you_send', DELETE: 'never_delete', NO_RIGHT: 'no_right', NOT_GIVEN: 'not_given', NOT_OFFERED: 'not_offered' });
const LOCK_WORDS = Object.freeze({
    [LOCK.SEND]: 'Only you can send.',
    [LOCK.DELETE]: 'AlianHub doesn\'t let agents delete anything.',
    [LOCK.NO_RIGHT]: 'You can\'t do this yourself in AlianHub, so the agent can\'t either.',
    [LOCK.NOT_GIVEN]: 'This agent was not given anything of this kind.',
    [LOCK.NOT_OFFERED]: 'Nothing of this kind is switched on in this workspace.',
});
const ALWAYS_OFF = Object.freeze({ [KIND.SEND]: LOCK.SEND, [KIND.DELETE]: LOCK.DELETE });
const CHANGEABLE = Object.freeze(KINDS.filter((kind) => !ALWAYS_OFF[kind]));

const KIND_WORDS = Object.freeze({
    [KIND.READ]: 'read tasks and comments', [KIND.FILES]: 'use files in the folder', [KIND.READ_APPS]: 'read connected apps',
    [KIND.COMMENT]: 'comment', [KIND.DRAFT]: 'save drafts', [KIND.TASKS]: 'make or change tasks',
    [KIND.SEND]: 'send anything', [KIND.DELETE]: 'delete anything',
});

const COMMENT_KEYS = new Set(['task.comment', 'comment.create', 'comment.update', 'chat.post', 'page.comment.create', 'page.comment.reply', 'page.comment.assign']);
const DRAFT_KEYS = new Set(['page.draft', 'page.create', 'page.update']);
const APP_READS = new Set(connectorTools.reads().map((tool) => tool.key));
const APP_WRITES = new Set(connectorTools.writes().map((tool) => tool.key));

const kindOf = (action) => {
    const key = String(action || '');
    if (registry.isNever(key) || /\.delete$/.test(key)) return KIND.DELETE;
    if (APP_READS.has(key)) return KIND.READ_APPS;
    const entry = registry.get(key);
    if (APP_WRITES.has(key) || (entry && entry.live)) return /draft/i.test(key) ? KIND.DRAFT : KIND.SEND;
    const write = entry ? Boolean(entry.write) : true;
    if (!write) return KIND.READ;
    if (COMMENT_KEYS.has(key)) return KIND.COMMENT;
    if (DRAFT_KEYS.has(key)) return KIND.DRAFT;
    return KIND.TASKS;
};

const hasChoices = (agent) => Boolean(agent && agent.actionChoices && typeof agent.actionChoices === 'object');

/* Reads start by themselves, or a new agent could not open the task it was given; every change starts at "ask" (PRD 7.3). */
const startingChoices = () => Object.fromEntries(CHANGEABLE.map((kind) => [kind, READ_KINDS.includes(kind) ? CHOICE.SELF : CHOICE.ASK]));

// runs.RUNS_ON.COMPUTER: requiring ./runs here would load the whole run machinery for every choice.
const ON_A_PC = 'computer';

const choicesOf = (agent) => {
    if (hasChoices(agent)) return agent.actionChoices;
    return agent && agent.runsOn === ON_A_PC ? startingChoices() : null;
};

const heldToChoices = (agent) => Boolean(choicesOf(agent));

const ownChoice = (agent, kind) => {
    if (ALWAYS_OFF[kind]) return CHOICE.NEVER;
    const choices = choicesOf(agent);
    if (!choices) return CHOICE.SELF;
    const value = choices[kind];
    return CHOICES.includes(value) ? value : CHOICE.ASK;
};

const nameOf = (agent) => (agent && agent.name) || 'This agent';

const reasonFor = (agent, kind, choice, write) => {
    const what = KIND_WORDS[kind];
    if (choice === CHOICE.NEVER) {
        return ALWAYS_OFF[kind]
            ? `${nameOf(agent)} may never ${what}: ${LOCK_WORDS[ALWAYS_OFF[kind]]}`
            : `${nameOf(agent)} may never ${what}: the person chose "Never" for it.`;
    }
    if (choice === CHOICE.ASK) {
        return write
            ? `the person chose "Ask me" before ${nameOf(agent)} may ${what}, so it waits for their yes`
            : `The person chose "Ask me" before ${nameOf(agent)} may ${what}, and a read cannot wait for a yes, so it was not done. Tell the person.`;
    }
    return '';
};

const rulesReasonFor = (agent, kind, choice, write) => {
    const what = KIND_WORDS[kind];
    const who = agent && agent.name ? agent.name : 'an agent';
    if (choice === CHOICE.NEVER) return `${who.charAt(0).toUpperCase()}${who.slice(1)} may never ${what}: the workspace's master rules say "Never".`;
    return write
        ? `the workspace's master rules say "Ask first" before ${who} may ${what}, so it waits for a yes`
        : `The workspace's master rules say "Ask first" before ${who} may ${what}, and a read cannot wait for a yes, so it was not done. Tell the person.`;
};

/* { kind, choice, write, byRules, reason } for one kind of action of `agent` (null for a caller with no agent record), as
 * the agent record says now, held to the workspace's master `limits` (./masterRules.js): the stricter of the two wins.
 * A tool of an app that lists its tools per connection has its kind only there, so its caller names the kind. */
const choiceOfKind = (agent, kind, limits = null) => {
    const write = !READ_KINDS.includes(kind);
    const own = heldToChoices(agent) ? ownChoice(agent, kind) : CHOICE.SELF;
    const limit = limits && CHOICES.includes(limits[kind]) ? limits[kind] : CHOICE.SELF;
    const byRules = STRICTNESS[limit] > STRICTNESS[own];
    const choice = byRules ? limit : own;
    return { kind, choice, write, byRules, reason: byRules ? rulesReasonFor(agent, kind, choice, write) : reasonFor(agent, kind, choice, write) };
};

const choiceFor = (agent, action, limits = null) => choiceOfKind(agent, kindOf(action), limits);

const stricterOf = (a, b) => (STRICTNESS[b] > STRICTNESS[a] ? b : a);

const activeActions = () => [...registry.ACTIONS, ...registryGroups.flatMap((group) => group.entries).filter((e) => e.enabled()).map((e) => e.action)];

const actionsOfKind = (kind, allowedActions) => {
    const allowed = Array.isArray(allowedActions) && allowedActions.length ? new Set(allowedActions.map(String)) : null;
    const all = activeActions().filter((action) => kindOf(action.key) === kind);
    return { all, given: allowed ? all.filter((action) => allowed.has(action.key)) : all };
};

/* Why a kind cannot be chosen for this agent and its owner, or null. `holderMay` is ./permissions.holderMay. */
const lockOf = async (companyId, agent, kind, holderMay) => {
    if (ALWAYS_OFF[kind]) return ALWAYS_OFF[kind];
    if (kind === KIND.FILES) return null;
    const { all, given } = actionsOfKind(kind, agent.allowedActions);
    if (!all.length) return LOCK.NOT_OFFERED;
    if (!given.length) return LOCK.NOT_GIVEN;
    const owner = { kind: 'human', userId: String(agent.ownerId || '') };
    for (const action of given) {
        // eslint-disable-next-line no-await-in-loop
        if ((await holderMay(companyId, owner, action.key, {}, { byWorkspaceRules: true })).allowed) return null;
    }
    return LOCK.NO_RIGHT;
};

/* The rows of "What <agent> may do": each kind with its choice, or locked with the reason. */
const rowsFor = async (companyId, agent) => {
    const { holderMay } = require('./permissions');
    const locks = await Promise.all(KINDS.map((kind) => lockOf(companyId, agent, kind, holderMay)));
    return KINDS.map((kind, i) => ({
        kind,
        choice: locks[i] ? CHOICE.NEVER : ownChoice(agent, kind),
        locked: Boolean(locks[i]),
        lockedReason: locks[i] || null,
        lockedWords: locks[i] ? LOCK_WORDS[locks[i]] : null,
    }));
};

const REFUSAL = Object.freeze({
    BODY: 'Send choices as { kind: "self" | "ask" | "never" }, or askAll: true.',
    KIND: (kind) => `"${kind}" is not a kind of action. Use one of ${CHANGEABLE.join(', ')}.`,
    CHOICE: (kind) => `The choice for ${kind} must be one of ${CHOICES.join(', ')}.`,
    LOCKED: (kind, words) => `${kind} is always off for this agent: ${words}`,
});

/* The map to store from what a person sent, or { error, status, kind }. Locked kinds may only stay "never". */
const nextChoices = (agent, rows, body = {}) => {
    const current = Object.fromEntries(CHANGEABLE.map((kind) => [kind, ownChoice(agent, kind)]));
    const locked = new Map(rows.filter((row) => row.locked).map((row) => [row.kind, row.lockedWords]));
    if (body.askAll === true) {
        // A read can't wait for a yes, so "ask about everything" leaves reads as they are.
        CHANGEABLE.filter((kind) => !locked.has(kind) && !READ_KINDS.includes(kind)).forEach((kind) => { current[kind] = CHOICE.ASK; });
        return { choices: current };
    }
    const asked = body.choices;
    if (!asked || typeof asked !== 'object' || Array.isArray(asked) || !Object.keys(asked).length) return { error: REFUSAL.BODY, status: 400 };
    for (const [kind, choice] of Object.entries(asked)) {
        if (!KINDS.includes(kind)) return { error: REFUSAL.KIND(kind), status: 400, kind };
        if (!CHOICES.includes(choice)) return { error: REFUSAL.CHOICE(kind), status: 400, kind };
        if (locked.has(kind) && choice !== CHOICE.NEVER) return { error: REFUSAL.LOCKED(kind, locked.get(kind)), status: 400, kind, code: 'locked' };
        if (!ALWAYS_OFF[kind]) current[kind] = choice;
    }
    return { choices: current };
};

module.exports = {
    KIND, KINDS, CHOICE, CHOICES, CHANGEABLE, READ_KINDS, LOCK, LOCK_WORDS, ALWAYS_OFF, REFUSAL,
    kindOf, hasChoices, heldToChoices, startingChoices, ownChoice, choiceFor, choiceOfKind, stricterOf, rowsFor, nextChoices,
};
