const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const logger = require('../../../Config/loggerConfig');
const { evaluate } = require('./expression');
const statusConditions = require('../helpers/statusConditions');
const { loadStatuses } = require('../helpers/projectStatuses');
const mongoose = require('mongoose');

// Which rules care about this event.
//
// Cache-then-walk, never query-per-event: a burst of task updates must not become
// a burst of database round trips. Same shape as the webhook dispatcher's
// hookCache, invalidated on rule CRUD so a save takes effect immediately rather
// than up to a TTL later.

const LOG_PREFIX = '[automation-matcher]';
const CACHE_TTL_MS = 60000;

// companyId -> { at, byTrigger: Map<eventType, rule[]> }
const ruleCache = new Map();

const indexRules = (rules) => {
    const byTrigger = new Map();
    (rules || []).forEach((rule) => {
        const type = rule?.trigger?.event || rule?.trigger;
        if (!type) return;
        if (!byTrigger.has(type)) byTrigger.set(type, []);
        byTrigger.get(type).push(rule);
    });
    return byTrigger;
};

/* Rules saved before status conditions were keyed still name statuses; resolving
 * those here makes them match without waiting for the migration. */
const withResolvedStatuses = async (companyId, rules) => {
    const needs = (rule) => statusConditions.needsStatusCatalogue(rule?.conditions);
    if (!(rules || []).some(needs)) return rules;
    const statuses = await loadStatuses(companyId).catch((error) => {
        logger.error(`${LOG_PREFIX} could not load statuses for ${companyId}: ${error.message}`);
        return [];
    });
    return rules.map((rule) => {
        if (!needs(rule)) return rule;
        const plain = rule.toObject ? rule.toObject() : rule;
        return { ...plain, conditions: statusConditions.normaliseStatusConditions(plain.conditions, statuses, plain.scope).conditions };
    });
};

async function loadRules(companyId) {
    const cached = ruleCache.get(companyId);
    if (cached && (Date.now() - cached.at) < CACHE_TTL_MS) return cached.byTrigger;
    try {
        // Disabled and soft-deleted rules are filtered at cache-build time so the
        // per-event walk never sees them.
        const rules = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.AUTOMATION_RULES,
            data: [{ enabled: true, deletedStatusKey: 0 }],
        }, 'find');
        const byTrigger = indexRules(await withResolvedStatuses(companyId, rules));
        ruleCache.set(companyId, { at: Date.now(), byTrigger });
        return byTrigger;
    } catch (error) {
        logger.error(`${LOG_PREFIX} could not load rules for ${companyId}: ${error.message}`);
        return new Map();
    }
}

/* The enabled rules a company holds on one trigger, from the same cache the matcher walks. */
const rulesFor = async (companyId, eventType) => (await loadRules(String(companyId))).get(eventType) || [];

const invalidate = (companyId) => { ruleCache.delete(String(companyId)); };
const invalidateAll = () => { ruleCache.clear(); };

/* The context a condition is evaluated against. Deliberately the envelope and
 * nothing more — a condition cannot reach the database, so evaluating one is
 * always cheap and always side-effect free. */
const contextFor = (envelope, outputs = {}) => ({
    task: statusConditions.withStatusRef(envelope.data || {}),
    previous: statusConditions.withStatusRef(envelope.previous || {}),
    actor: envelope.actor || {},
    scope: envelope.scope || {},
    entity: envelope.entity || {},
    changedFields: statusConditions.withStatusChange(envelope.changedFields || []),
    steps: outputs,
});

/* A rule only sees events from projects it is scoped to. `allProjects` is the
 * default because that is what the v1 rules meant. */
const inScope = (rule, envelope) => {
    const scope = rule.scope || {};
    if (scope.allProjects !== false) return true;
    const ids = (scope.projectIds || []).map(String);
    if (!ids.length) return true;
    return ids.includes(String(envelope.scope?.projectId || ''));
};

/* Automation-authored events are ignored unless a rule opts in. Without this a
 * rule that sets priority on status change, plus a rule that sets status on
 * priority change, is an infinite loop that costs one tenant their database. */
const acceptsActor = (rule, envelope) => {
    const kind = envelope.actor?.kind;
    if (kind === 'import') return false;
    if (kind !== 'automation' && kind !== 'agent') return true;
    return rule.reactToAutomation === true;
};

const usesField = (node, field) => Boolean(node && typeof node === 'object')
    && (node.field === field || (Array.isArray(node.args) && node.args.some((arg) => usesField(arg, field))) || usesField(node.arg, field));

/* An epic's status is not on the task, so the one read a condition needs is made here, and only when a rule asks for it. */
const epicStatusOf = async (companyId, epicId) => {
    if (!/^[0-9a-fA-F]{24}$/.test(String(epicId || ''))) return null;
    const epic = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.EPICS,
        data: [{ _id: new mongoose.Types.ObjectId(String(epicId)), deletedStatusKey: { $ne: 1 } }, { status: 1 }],
    }, 'findOne').catch(() => null);
    return epic ? epic.status || null : null;
};

const withEpicStatus = async (companyId, ctx, conditions) => (usesField(conditions, 'epicStatus')
    ? { ...ctx, task: { ...ctx.task, epicStatus: await epicStatusOf(companyId, ctx.task.epicId) } }
    : ctx);

async function match(companyId, envelope) {
    const byTrigger = await loadRules(companyId);
    const candidates = byTrigger.get(envelope.type) || [];
    if (!candidates.length) return [];

    const ctx = contextFor(envelope);
    if (candidates.some((rule) => usesField(rule.conditions, 'epicStatus'))) {
        ctx.task = { ...ctx.task, epicStatus: await epicStatusOf(companyId, ctx.task.epicId) };
    }
    return candidates.filter((rule) => {
        if (!inScope(rule, envelope)) return false;
        if (!acceptsActor(rule, envelope)) return false;
        try {
            return evaluate(rule.conditions, ctx);
        } catch (error) {
            // A rule whose conditions throw is a broken rule, not a broken engine.
            logger.error(`${LOG_PREFIX} rule ${rule._id} conditions threw: ${error.message}`);
            return false;
        }
    });
}

module.exports = { match, rulesFor, invalidate, invalidateAll, contextFor, withEpicStatus, inScope, acceptsActor, indexRules, CACHE_TTL_MS };
