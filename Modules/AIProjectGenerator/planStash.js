'use strict';

const crypto = require('crypto');
const cache = require('../../Config/cache');

const plans = cache.durable('plan');

// /execute builds only what /plan proposed, so the plan, the brief it was built from and the guide drafted for it
// are the server's copies, kept for the generator session. A plan builds one project.
// A build holds its plan with a claim token whose lease it renews while it runs, up to MAX_HOLD_SECONDS, so a build
// that never finishes does not hold the plan for good. Only the holder of the token can release or use up the plan.

const PLAN_TTL_SECONDS = 60 * 60;
const CLAIM_TTL_SECONDS = 5 * 60;
const MAX_HOLD_SECONDS = 45 * 60;
const PLANS_PER_PERSON = 3;
const PLAN_EXPIRED = 'This plan has expired. Generate it again.';
const PLAN_IN_USE = 'This plan is already being built.';
const PLANS_BUSY = 'Your last plans are all being built. Wait for one to finish, then generate again.';

const cacheKey = (kind, uid, id) => `aipg:${kind}:${uid}:${id}`;
const indexKey = (uid) => cacheKey('plans', uid, 'index');
const claimKey = (kind, uid, planId) => cacheKey(`${kind}claim`, uid, planId);

const isClaimed = ({ uid, planId, kind = 'plan' }) => plans.has(claimKey(kind, uid, planId));
const holds = async ({ uid, planId, kind = 'plan', token }) => Boolean(token) && (await plans.get(claimKey(kind, uid, planId))) === token;

/* Without a token only an unclaimed plan is forgotten; with one, only while that token still holds it. */
const forgetPlan = async ({ uid, planId, token }) => {
    if (token ? !(await holds({ uid, planId, token })) : await isClaimed({ uid, planId })) return false;
    await plans.del([cacheKey('plan', uid, planId), cacheKey('guide', uid, planId), claimKey('plan', uid, planId)]);
    const ids = (await plans.get(indexKey(uid))) || [];
    if (ids.includes(planId)) await plans.set(indexKey(uid), ids.filter((id) => id !== planId), PLAN_TTL_SECONDS);
    return true;
};

const onlyThose = async (ids, test) => {
    const answers = await Promise.all(ids.map(test));
    return ids.filter((id, at) => answers[at]);
};

const livePlanIds = async (uid) => onlyThose((await plans.get(indexKey(uid))) || [], (id) => plans.has(cacheKey('plan', uid, id)));
const unclaimed = (uid, ids) => onlyThose(ids, async (planId) => !(await isClaimed({ uid, planId })));

const hasRoomForPlan = async (uid) => {
    const ids = await livePlanIds(uid);
    return ids.length < PLANS_PER_PERSON || (await unclaimed(uid, ids)).length > 0;
};

/* The new plan's id, or null when every plan the person keeps is being built. */
const rememberPlan = async ({ uid, companyId, plan, approvedBrief = '', assumptions = [] }) => {
    if (!(await hasRoomForPlan(uid))) return null;
    const planId = crypto.randomBytes(12).toString('hex');
    const kept = await livePlanIds(uid);
    await plans.set(cacheKey('plan', uid, planId), { companyId, uid: String(uid), plan, approvedBrief, assumptions, createdAt: Date.now() }, PLAN_TTL_SECONDS);
    const surplus = Math.max(0, kept.length + 1 - PLANS_PER_PERSON);
    const oldest = surplus ? (await unclaimed(uid, kept)).slice(0, surplus) : [];
    await Promise.all(oldest.map((id) => forgetPlan({ uid, planId: id })));
    await plans.set(indexKey(uid), [...kept.filter((id) => !oldest.includes(id)), planId], PLAN_TTL_SECONDS);
    return planId;
};

const storedPlan = async ({ uid, companyId, planId }) => {
    if (typeof planId !== 'string' || !planId) return null;
    const stash = await plans.get(cacheKey('plan', uid, planId));
    if (!stash || stash.companyId !== companyId || stash.uid !== String(uid)) return null;
    return stash;
};

/* The claim token of the build that takes the plan; null when the plan is gone or another build holds it. The
 * claim comes first and the plan is looked at under it, so a plan used up in between is not built twice. */
const claimPlan = async ({ uid, planId, kind = 'plan' }) => {
    const token = crypto.randomBytes(12).toString('hex');
    if (!(await plans.claim(claimKey(kind, uid, planId), token, CLAIM_TTL_SECONDS))) return null;
    if (await plans.has(cacheKey(kind, uid, planId))) return token;
    await plans.release(claimKey(kind, uid, planId), token);
    return null;
};

const heldKey = (claim) => claimKey(claim.kind || 'plan', claim.uid, claim.planId);

const renewClaim = async (claim) => Boolean(claim.token) && plans.extend(heldKey(claim), claim.token, CLAIM_TTL_SECONDS);

const releasePlan = async (claim) => Boolean(claim.token) && plans.release(heldKey(claim), claim.token);

/* Renews the claim while `running` is unsettled, for at most `upTo` ms. A renewal that could not be asked for is
 * tried again; one that was refused means the claim is no longer this build's. */
const keepClaimWhile = (claim, running, { every = (CLAIM_TTL_SECONDS * 1000) / 3, upTo = MAX_HOLD_SECONDS * 1000 } = {}) => {
    const stopAt = Date.now() + upTo;
    const timer = setInterval(async () => {
        const kept = Date.now() < stopAt && await renewClaim(claim).catch(() => true);
        if (!kept) clearInterval(timer);
    }, every);
    if (timer.unref) timer.unref();
    return Promise.resolve(running).finally(() => clearInterval(timer));
};

const rememberGuide = async ({ uid, companyId, planId, guide }) => {
    if (!(await storedPlan({ uid, companyId, planId }))) return false;
    await plans.set(cacheKey('guide', uid, planId), { companyId, guide }, PLAN_TTL_SECONDS);
    return true;
};

const storedGuide = async ({ uid, companyId, planId }) => {
    const stash = await plans.get(cacheKey('guide', uid, planId));
    return stash && stash.companyId === companyId ? stash.guide : null;
};

const rememberTasksPlan = async ({ uid, companyId, projectId, mode, plan }) => {
    const planId = crypto.randomBytes(12).toString('hex');
    await plans.set(cacheKey('tasksplan', uid, planId), { companyId, uid: String(uid), projectId: String(projectId), mode, plan, createdAt: Date.now() }, PLAN_TTL_SECONDS);
    return planId;
};

const storedTasksPlan = async ({ uid, companyId, projectId, planId }) => {
    if (typeof planId !== 'string' || !planId) return null;
    const stash = await plans.get(cacheKey('tasksplan', uid, planId));
    if (!stash || stash.companyId !== companyId || stash.uid !== String(uid) || stash.projectId !== String(projectId)) return null;
    return stash;
};

const forgetTasksPlan = async ({ uid, planId, token }) => {
    if (!(await holds({ uid, planId, kind: 'tasksplan', token }))) return false;
    await plans.del([cacheKey('tasksplan', uid, planId), claimKey('tasksplan', uid, planId)]);
    return true;
};

const rememberBrief = (uid, briefId, brief, ttlSeconds) => plans.set(cacheKey('brief', uid, briefId), brief, ttlSeconds);
const storedBrief = async (uid, briefId) => (typeof briefId === 'string' ? plans.get(cacheKey('brief', uid, briefId)) : undefined);

module.exports = {
    PLAN_TTL_SECONDS, CLAIM_TTL_SECONDS, MAX_HOLD_SECONDS, PLANS_PER_PERSON, PLAN_EXPIRED, PLAN_IN_USE, PLANS_BUSY, cacheKey,
    rememberPlan, hasRoomForPlan, storedPlan, claimPlan, renewClaim, releasePlan, keepClaimWhile, isClaimed, forgetPlan, rememberGuide, storedGuide,
    rememberTasksPlan, storedTasksPlan, forgetTasksPlan, rememberBrief, storedBrief,
};
