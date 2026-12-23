const crypto = require('crypto');
const mongoose = require('mongoose');
const logger = require('../../Config/loggerConfig');
const { dbCollections } = require('../../Config/collections');
const { ACTIVE_SEAT } = require('../../Config/seatStatus');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');

const multer = require('../../utils/contextMulter');

const { getProvider, isAnyProviderConfigured } = require('../AICore/llmProvider');
const { isProviderError } = require('../AICore/providerError');
const { FEATURES } = require('../AICore/features');
const { COVERAGE_POINTS, PlanSchema, ClarifyResponseSchema, TasksPlanSchema, TasksResponseSchema, TasksOnlyPlanSchema, TasksOnlyResponseSchema, SprintsOnlyPlanSchema, SprintsOnlyResponseSchema, sanitizeMemberIds, sanitizeTaskPlanMemberIds, tryParseJson } = require('./schemaValidator');
const { buildSystemPrompt, buildUserMessage, buildRepairPrompt, buildTasksSystemPrompt, buildTasksUserMessage } = require('./promptBuilder');
const { briefUpload, extractFromFile, safeUnlink, MAX_BRIEF_BYTES } = require('./briefExtractor');
const { attachSplit } = require('./planSplit');
const planAutomations = require('./planAutomations');
const { usageFromResult, addUsage, summarize } = require('../AICore/usage');
const planRules = require('./planRules');
const planViews = require('./planViews');
const planDashboard = require('./planDashboard');
const planPicks = require('./planPicks');
const sseEmitter = require('./sseEmitter');
const { PLAN_EXPIRED, PLAN_IN_USE, PLANS_BUSY, rememberPlan, hasRoomForPlan, storedPlan, storedGuide, claimPlan, releasePlan, keepClaimWhile, isClaimed, forgetPlan, rememberTasksPlan, storedTasksPlan, forgetTasksPlan, rememberBrief, storedBrief } = require('./planStash');
const orchestrator = require('./orchestrator');
const clarifier = require('./clarifier');
const memoryStore = require('../Agents/memory');
const { resolveProjectId, canEditProject } = require('./projectAccess');
const { resolveProjectSkills, getActiveSkillSlugs } = require('../settings/ProjectSkills/helper');
const { normaliseSource, cleanProposalId, numericProposalId, validateProposalId } = require('../Project/helpers/projectSourceRules');
const { normalizePlanColors } = orchestrator;
const { sessionTenantOf, TenantError } = require('../../Config/tenant');

const BRIEF_TTL_SECONDS = 30 * 60;       // 30 min
const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;
const MAX_GUIDE_MARKDOWN_CHARS = 20000;

// AI task-creation modes (AHE-3777 enhancement):
//   'full'    — sprints + tasks (original behavior)
//   'tasks'   — a flat list of tasks appended to an existing sprint
//   'sprints' — sprint names only, no tasks
function normalizeTasksMode(raw) {
    return (raw === 'tasks' || raw === 'sprints') ? raw : 'full';
}
const MODE_PERMISSIONS = {
    sprints: ['project.project_sprint_create'],
    tasks: ['task.task_create'],
    full: ['project.project_sprint_create', 'task.task_create'],
};

/* Answers the response and returns false when the caller may not add this mode's
 * work to the project. A project they cannot open is 404, so its existence is not
 * confirmed. */
async function guardTaskTarget(res, { companyId, uid, projectId, mode }) {
    const access = await canEditProject({ companyId, uid, projectId, permissions: MODE_PERMISSIONS[mode] });
    if (access.hidden) { sendError(res, 404, 'Project not found'); return false; }
    if (access.forbidden) { sendError(res, 403, 'You do not have permission to add work to this project'); return false; }
    return true;
}
function tasksPlanSchemaForMode(mode) {
    if (mode === 'tasks') return TasksOnlyPlanSchema;
    if (mode === 'sprints') return SprintsOnlyPlanSchema;
    return TasksPlanSchema;
}
function tasksResponseSchemaForMode(mode) {
    if (mode === 'tasks') return TasksOnlyResponseSchema;
    if (mode === 'sprints') return SprintsOnlyResponseSchema;
    return TasksResponseSchema;
}

function token() {
    return crypto.randomBytes(12).toString('hex');
}

function sendError(res, status, message) {
    return res.status(status).send({ status: false, statusText: message });
}

/* A provider's auth failure is the server's configuration, never the caller's
 * credentials, so it must not surface as a 401 the client would log out on. */
const PROVIDER_ERROR_HTTP = {
    rate_limit: 429, quota: 402, auth: 503, permission: 503, overloaded: 503, server: 503, network: 503,
    timeout: 504, invalid_request: 400, context_length: 400, content_filter: 400, not_found: 400,
};

function llmErrorToHttpStatus(error) {
    if (isProviderError(error)) return PROVIDER_ERROR_HTTP[error.type] || 500;
    return error && error.code === 'LLM_INVALID_OUTPUT' ? 502 : 500;
}

function resolveCompanyId(req) {
    if (!req.aud) return null;
    try {
        return sessionTenantOf(req);
    } catch (error) {
        if (error instanceof TenantError) return null;
        throw error;
    }
}

async function loadActiveMembers(companyId) {
    try {
        const result = await MongoDbCrudOpration(companyId, {
            type: dbCollections.COMPANY_USERS,
            data: [{ ...ACTIVE_SEAT }, { _id: 1, userId: 1, Employee_Name: 1, email: 1, role: 1, designation: 1 }],
        }, 'find');
        return Array.isArray(result) ? result.filter((m) => m.userId).map((m) => ({
            id: String(m.userId),
            name: m.Employee_Name || m.email || 'Unknown',
            role: m.role || m.designation || '',
        })) : [];
    } catch (e) {
        logger.error(`AIPG loadActiveMembers error: ${e && e.message ? e.message : e}`);
        return [];
    }
}

async function callLlmForPlan({ description, additionalRequirements, briefText, members, clarifications, availableSkills, selectedSkills, approvedBrief, assumptions, companyId, userId }) {
    const provider = getProvider();
    const spend = { feature: FEATURES.PROJECT_PLAN, companyId, userId };
    const systemPrompt = buildSystemPrompt();
    const memory = await memoryStore.contextFor({ companyId, userId });
    const userMessage = buildUserMessage({ description, additionalRequirements, briefText, members, clarifications, availableSkills, selectedSkills, approvedBrief, assumptions, memory });
    // A generous ask, not a target: each provider clamps this to its own output
    // ceiling, so requesting more than a given model supports is harmless. The
    // old 32000 predated tasks carrying estimates and sub-tasks — every
    // sub-task adds a name, an estimate and a description to the JSON, so the
    // same size of plan now costs far more output and was truncating mid-plan.
    const maxTokens = Number(process.env.LLM_MAX_TOKENS_PLAN) || 262144;

    const firstAttempt = await provider.chat({
        systemPrompt,
        messages: [{ role: 'user', content: userMessage }],
        jsonMode: true,
        maxTokens,
        temperature: 0.4,
        spend,
    });

    // Truncation short-circuit: if the model hit max_tokens, the JSON is
    // physically incomplete and a repair pass with the same budget will
    // hit the same wall. Surface a clear "raise the budget" error
    // immediately instead of burning a second LLM call.
    if (firstAttempt.truncated) {
        const err = new Error(
            'The AI ran out of output token budget mid-plan. Raise LLM_MAX_TOKENS_PLAN '
            + `(currently ${maxTokens}) in your .env to give it more room, or describe a smaller project.`,
        );
        err.code = 'LLM_TRUNCATED';
        throw err;
    }

    const tryValidate = (raw) => {
        const parsed = tryParseJson(raw);
        if (!parsed.ok) return { ok: false, error: `JSON parse failed: ${parsed.error}` };
        const result = ClarifyResponseSchema.safeParse(parsed.value);
        if (!result.success) {
            const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
            return { ok: false, error: issues };
        }
        return { ok: true, value: result.data };
    };

    let validated = tryValidate(firstAttempt.content);
    // The input/output split is kept rather than collapsed to a total: output
    // tokens cost several times what input tokens do, so a total alone cannot
    // be priced. The repair pass below adds into the same tally.
    let usage = usageFromResult(firstAttempt);
    let repairAttempt = null;

    if (!validated.ok) {
        // One repair pass.
        repairAttempt = await provider.chat({
            systemPrompt,
            messages: [
                { role: 'user', content: userMessage },
                { role: 'assistant', content: firstAttempt.content },
                { role: 'user', content: buildRepairPrompt(firstAttempt.content, validated.error) },
            ],
            jsonMode: true,
            maxTokens,
            temperature: 0.2,
            spend,
        });
        // Counted before the guards below: a repair pass that then fails still
        // consumed tokens, and the user is still billed for them.
        usage = addUsage(usage, usageFromResult(repairAttempt));
        // Same truncation guard on the repair pass.
        if (repairAttempt.truncated) {
            const err = new Error(
                'The AI ran out of output token budget on the repair attempt. Raise '
                + `LLM_MAX_TOKENS_PLAN (currently ${maxTokens}) in your .env, or describe a smaller project.`,
            );
            err.code = 'LLM_TRUNCATED';
            throw err;
        }
        validated = tryValidate(repairAttempt.content);
        if (!validated.ok) {
            const err = new Error(`LLM output failed validation after repair: ${validated.error}`);
            err.code = 'LLM_INVALID_OUTPUT';
            err.details = validated.error;
            throw err;
        }
    }

    // `model` is the model id (claude-sonnet-4-6), which is what pricing keys
    // off — not the provider name. Both are reported: the id prices the run,
    // the provider name says which integration served it.
    const modelId = (repairAttempt && repairAttempt.model) || firstAttempt.model || '';
    return {
        result: validated.value,
        usage: summarize(usage, modelId),
        provider: (provider && provider.name) || 'unknown',
        model: modelId || (provider && provider.name) || 'unknown',
    };
}

async function generatePlanForJob({ jobId, uid, companyId, description, additionalRequirements, briefText, isPrivateSpace, clarifications, selectedSkills, approvedBrief, assumptions }) {
    const emit = (payload) => sseEmitter.emit(jobId, payload);

    try {
        emit({ event: 'progress', phase: 'plan', step: 'context', status: 'started' });
        const members = await loadActiveMembers(companyId);
        const availableSkills = await getActiveSkillSlugs(companyId);
        emit({ event: 'progress', phase: 'plan', step: 'context', status: 'done' });

        // Generate the full plan in the background; the HTTP request already
        // returned a job id, so slow LLM responses no longer trip the proxy.
        emit({ event: 'progress', phase: 'plan', step: 'ai', status: 'started' });
        const { result, usage, model, provider } = await callLlmForPlan({
            description, additionalRequirements, briefText, members, clarifications, availableSkills, selectedSkills, approvedBrief, assumptions, companyId, userId: String(uid),
        });

        let { plan } = result;
        if (!plan) {
            throw new Error('The AI did not return a plan. Please try again.');
        }
        try {
            const allowed = new Set(members.map((m) => String(m.id)));
            const sanitized = sanitizeMemberIds(plan, allowed);
            plan = sanitized.plan;
        } catch (_e) { /* leave as-is */ }

        // Name the sprints for the weeks they run, here rather than at creation,
        // so the review screen shows the names the project will actually get.
        // Previously the review displayed the model's working titles and the
        // real weekly names only appeared after "Create everything", which read
        // as the plan having changed behind the user's back.
        //
        // The prefix is the plan's project code. A code collision at creation
        // can still shift it (EPLP -> EPLP2), so the orchestrator recomputes
        // with the final code — this is the preview, and the two agree except
        // in that rare case.
        if (plan && Array.isArray(plan.sprints) && plan.sprints.length) {
            const previewNames = planRules.weeklySprintNames({
                prefix: (plan.project && plan.project.ProjectCode) || '',
                count: plan.sprints.length,
            });
            plan.sprints.forEach((sprint, i) => {
                if (previewNames[i]) sprint.sprintName = previewNames[i];
            });
        }

        // The user's explicit public/private choice always wins over whatever
        // the LLM picked.
        if (plan && plan.project && typeof isPrivateSpace === 'boolean') {
            plan.project.isPrivateSpace = isPrivateSpace;
        }

        if (plan && typeof plan === 'object') {
            const trimmed = planAutomations.trimRules(plan.rules, plan.project);
            plan.rules = trimmed.kept;
            plan.rulesDropped = trimmed.dropped;
        }

        // Re-validate after sanitization, then normalize status colors so the
        // preview chips look identical to the saved project (same "bg = text + 35"
        // convention the orchestrator applies at save time). We deliberately
        // do NOT rename the first status to "To Do" — Phase A respects the
        // domain-specific name the model picked.
        const reCheck = PlanSchema.safeParse(plan);
        if (!reCheck.success) {
            const issues = reCheck.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
            throw new Error(`Plan failed final validation: ${issues}`);
        }
        plan = await attachSplit(normalizePlanColors(reCheck.data), { companyId, assumptions });
        const { kept, dropped } = planViews.trimViews(plan.views);
        plan.views = kept;
        plan.viewsDropped = dropped;
        const board = planDashboard.trimDashboard(plan.dashboard);
        if (board.kept) plan.dashboard = board.kept;
        else delete plan.dashboard;
        if (board.dropped) plan.dashboardDropped = board.dropped;
        Object.assign(plan, planPicks.marksOf(await planPicks.locksFor({ companyId, uid, plan })));

        const planId = await rememberPlan({ uid, companyId, plan, approvedBrief, assumptions });
        if (!planId) {
            const busy = new Error(PLANS_BUSY);
            busy.code = 'PLANS_BUSY';
            throw busy;
        }

        emit({
            event: 'complete',
            phase: 'plan',
            status: true,
            needsClarification: false,
            planId,
            plan,
            // tokensUsed stays for anything already reading it; `usage` carries
            // the split plus the priced cost.
            tokensUsed: usage.totalTokens,
            usage,
            model,
            provider,
        });
    } catch (error) {
        logger.error(`AIPG plan job error: ${error && error.message ? error.message : error}`);
        emit({
            event: 'error',
            phase: 'plan',
            error: error && error.message ? error.message : 'Plan generation failed. Please try again.',
            code: error && error.code ? error.code : undefined,
        });
    }
}

// Wraps multer.single so multer's MulterError ('LIMIT_FILE_SIZE',
// 'LIMIT_UNEXPECTED_FILE', filter rejections, etc.) becomes a clean
// {status:false, statusText} response the frontend already knows how to
// surface — instead of falling through to Express's default handler and
// turning into the opaque "Request failed with status code 500" the user saw.
function briefUploadMiddleware(req, res, next) {
    briefUpload.single('file')(req, res, (err) => {
        if (!err) return next();
        if (err instanceof multer.MulterError) {
            if (err.code === 'LIMIT_FILE_SIZE') {
                const maxMb = Math.round(MAX_BRIEF_BYTES / (1024 * 1024));
                return sendError(res, 413, `File is too large. Maximum allowed size is ${maxMb} MB.`);
            }
            if (err.code === 'LIMIT_UNEXPECTED_FILE') {
                return sendError(res, 400, 'Unexpected file field. Use the "file" upload field.');
            }
            if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_PART_COUNT') {
                return sendError(res, 400, 'Only one file is allowed per upload.');
            }
            return sendError(res, 400, err.message || 'File upload failed.');
        }
        // fileFilter rejection (unsupported mimetype) lands here as a plain Error.
        const msg = (err && err.message) || 'Unsupported file. Please upload a PDF, DOCX, TXT or MD file under 10 MB.';
        return sendError(res, 400, msg);
    });
}

/* What needs no file is asked before one is read. The company is asked again once the fields of the request are in. */
function briefAsked(req, res, next) {
    if (!isAnyProviderConfigured()) return sendError(res, 503, 'AI provider is not configured');
    if (!req.uid) return sendError(res, 401, 'Unauthorized');
    if (!resolveCompanyId(req)) return sendError(res, 403, 'Company access denied');
    return next();
}

exports.uploadBrief = [
    briefAsked,
    briefUploadMiddleware,
    async (req, res) => {
        const uid = req.uid;
        const companyId = resolveCompanyId(req);
        if (!companyId) {
            if (req.file) safeUnlink(req.file.path);
            return sendError(res, 403, 'Company access denied');
        }
        if (!req.file) return sendError(res, 400, 'No file uploaded (field name: file)');

        try {
            const extracted = await extractFromFile(req.file);
            safeUnlink(req.file.path);

            const briefId = token();
            await rememberBrief(uid, briefId, {
                text: extracted.text,
                companyId,
                uid,
                createdAt: Date.now(),
            }, BRIEF_TTL_SECONDS);

            return res.send({
                status: true,
                briefId,
                tokenEstimate: extracted.tokenEstimate,
                truncated: extracted.truncated,
                charCount: extracted.finalLength,
                mimetype: extracted.mimetype,
            });
        } catch (error) {
            if (req.file && req.file.path) safeUnlink(req.file.path);
            logger.error(`AIPG uploadBrief error: ${error && error.message ? error.message : error}`);
            return sendError(res, 400, error && error.message ? error.message : 'Failed to read brief');
        }
    },
];

exports.plan = async (req, res) => {
    if (!isAnyProviderConfigured()) {
        return sendError(res, 503, 'AI provider is not configured');
    }
    try {
        const uid = req.uid;
        if (!uid) return sendError(res, 401, 'Unauthorized');
        const companyId = resolveCompanyId(req);
        if (!companyId) return sendError(res, 403, 'Company access denied');

        const description = String((req.body && req.body.description) || '').trim();
        // The approved brief supersedes the description; a client that sends
        // only the brief is not asked for a description it no longer needs.
        const approvedBrief = String((req.body && req.body.approvedBrief) || '').trim().slice(0, MAX_APPROVED_BRIEF_CHARS);
        if (approvedBrief.length < 20 && description.length < 20) return sendError(res, 400, 'Description must be at least 20 characters');
        const assumptions = sanitizeAssumptions(req.body && req.body.assumptions);
        if (!(await hasRoomForPlan(uid))) return plansBusy(res);

        // "Additional requirements" textarea from Step 1 of the wizard — the
        // single biggest "match my requirements" lever. Capped at 2000 chars
        // so a runaway paste can't dominate the prompt.
        const additionalRequirements = String((req.body && req.body.additionalRequirements) || '').trim().slice(0, 2000);
        let briefText = '';
        if (req.body && req.body.briefId) {
            const stash = await storedBrief(uid, req.body.briefId);
            if (stash && stash.companyId === companyId) briefText = stash.text;
        }

        // Optional clarifications from the new Clarify step. The frontend
        // sends an array of { id, question, category, type, answer, skipped }
        // objects — one entry per question that was asked. We sanitize
        // here so the prompt builder gets a clean shape regardless of
        // what the client posted.
        const clarifications = sanitizeClarifications(req.body && req.body.clarifications);

        // The technology the team picked in the Describe step. Resolved through
        // the same company catalog the execute step uses, so a client cannot
        // put arbitrary text into the prompt — unknown slugs are dropped rather
        // than forwarded.
        const selectedSkills = await resolveProjectSkills(
            companyId,
            req.body && Array.isArray(req.body.skills) ? req.body.skills : [],
        );

        const jobId = token();

        // Reply immediately so reverse proxies do not 504 while the LLM is
        // thinking. The client subscribes to /api/v1/ai-progress/:jobId for
        // the final plan payload, using the same bearer-style random job id
        // pattern as the execute flow.
        res.send({ status: true, jobId, queued: true });

        setTimeout(() => {
            generatePlanForJob({
                jobId,
                uid,
                companyId,
                description,
                additionalRequirements,
                briefText,
                isPrivateSpace: !!(req.body && req.body.isPrivateSpace),
                clarifications,
                selectedSkills,
                approvedBrief,
                assumptions,
            }).catch((error) => {
                logger.error(`AIPG plan job outer error: ${error && error.message ? error.message : error}`);
                sseEmitter.emit(jobId, {
                    event: 'error',
                    phase: 'plan',
                    error: error && error.message ? error.message : 'Plan generation failed. Please try again.',
                });
            });
        }, 200);
        return;
    } catch (error) {
        logger.error(`AIPG plan error: ${error && error.message ? error.message : error}`);
        const httpCode = llmErrorToHttpStatus(error);
        return sendError(res, httpCode, error && error.message ? error.message : 'Plan generation failed. Please try again.');
    }
};

// /clarify generates a small set of clarifying questions tailored to the
// brief. The frontend renders them as a Q&A step BEFORE plan generation;
// the user's answers are then posted back with /plan so the model has
// authoritative context for the plan. Synchronous (small token budget,
// no SSE) — the request returns the questions JSON inline.
exports.clarify = async (req, res) => {
    if (!isAnyProviderConfigured()) {
        return sendError(res, 503, 'AI provider is not configured');
    }
    try {
        const uid = req.uid;
        if (!uid) return sendError(res, 401, 'Unauthorized');
        const companyId = resolveCompanyId(req);
        if (!companyId) return sendError(res, 403, 'Company access denied');

        const description = String((req.body && req.body.description) || '').trim();
        if (description.length < 20) return sendError(res, 400, 'Description must be at least 20 characters');

        const additionalRequirements = String((req.body && req.body.additionalRequirements) || '').trim().slice(0, 2000);
        let briefText = '';
        if (req.body && req.body.briefId) {
            const stash = await storedBrief(uid, req.body.briefId);
            if (stash && stash.companyId === companyId) briefText = stash.text;
        }

        const previousAnswers = sanitizeClarifications(req.body && req.body.previousAnswers);
        const round = Number(req.body && req.body.round) || undefined;
        const project = await resolveProjectId({ companyId, uid, projectId: req.body && req.body.projectId });
        if (project.hidden) return sendError(res, 404, 'Project not found');

        const result = await clarifier.generateClarifyingQuestions({
            description,
            additionalRequirements,
            briefText,
            previousAnswers,
            round,
            companyId,
            userId: String(uid),
            projectId: project.projectId,
        });
        const { understanding, questions, coverage, maxRounds, usage, model, provider } = result;

        // Top-level fields are what the existing wizard reads; `data` is the
        // agreed contract shape for the new steps.
        return res.send({
            status: true,
            understanding,
            questions,
            coverage,
            round: result.round,
            maxRounds,
            data: { coverage, round: result.round, maxRounds, questions, understanding },
            tokensUsed: usage.totalTokens,
            usage,
            model,
            provider,
        });
    } catch (error) {
        logger.error(`AIPG clarify error: ${error && error.message ? error.message : error}`);
        // Non-fatal: a clarify failure should NOT block the user. The
        // frontend treats a non-OK response as "skip Q&A, go straight to
        // plan" — same fallback used when the brief is already complete.
        const httpCode = llmErrorToHttpStatus(error);
        return sendError(res, httpCode, error && error.message ? error.message : 'Could not generate clarifying questions. You can continue without them.');
    }
};

/**
 * Defensive sanitization of the `clarifications` payload coming from the
 * client. Drops anything not shaped like a {id, question, …} entry and
 * caps the array length so a malicious or buggy client can't bloat the
 * prompt. Returns null if the input is missing/empty/invalid so callers
 * can treat "no clarifications" uniformly.
 */
function sanitizeClarifications(raw) {
    if (!Array.isArray(raw) || !raw.length) return null;
    const out = [];
    for (const entry of raw.slice(0, 12)) {
        if (!entry || typeof entry !== 'object') continue;
        const id = typeof entry.id === 'string' ? entry.id.slice(0, 60) : '';
        const question = typeof entry.question === 'string' ? entry.question.slice(0, 280) : '';
        if (!id || !question) continue;
        out.push({
            id,
            question,
            point: COVERAGE_POINTS.includes(entry.point) ? entry.point : undefined,
            category: typeof entry.category === 'string' ? entry.category.slice(0, 40) : 'misc',
            type: typeof entry.type === 'string' ? entry.type.slice(0, 40) : 'text',
            answer: entry.answer === undefined ? null : entry.answer,
            skipped: !!entry.skipped,
            unknown: !!entry.unknown,
        });
    }
    return out.length ? out : null;
}

const MAX_APPROVED_BRIEF_CHARS = 20000;

function sanitizeAssumptions(raw) {
    if (!Array.isArray(raw) || !raw.length) return [];
    const out = [];
    for (const entry of raw.slice(0, 30)) {
        const text = typeof entry === 'string' ? entry : (entry && typeof entry.text === 'string' ? entry.text : '');
        if (!text.trim()) continue;
        const point = entry && COVERAGE_POINTS.includes(entry.point) ? entry.point : 'other';
        out.push({ point, text: text.trim().slice(0, 500) });
    }
    return out;
}

// /brief rewrites description + upload + answers into the five headed
// sections plus assumptions. The markdown it returns is what the user edits
// and approves, and what /plan then receives as `approvedBrief`.
exports.brief = async (req, res) => {
    if (!isAnyProviderConfigured()) {
        return sendError(res, 503, 'AI provider is not configured');
    }
    try {
        const uid = req.uid;
        if (!uid) return sendError(res, 401, 'Unauthorized');
        const companyId = resolveCompanyId(req);
        if (!companyId) return sendError(res, 403, 'Company access denied');

        const description = String((req.body && req.body.description) || '').trim();
        if (description.length < 20) return sendError(res, 400, 'Description must be at least 20 characters');

        const additionalRequirements = String((req.body && req.body.additionalRequirements) || '').trim().slice(0, 2000);
        let briefText = '';
        if (req.body && req.body.briefId) {
            const stash = await storedBrief(uid, req.body.briefId);
            if (stash && stash.companyId === companyId) briefText = stash.text;
        }
        const answers = sanitizeClarifications(req.body && req.body.answers) || [];
        const project = await resolveProjectId({ companyId, uid, projectId: req.body && req.body.projectId });
        if (project.hidden) return sendError(res, 404, 'Project not found');

        const { brief, coverage, usage, model, provider } = await clarifier.draftBrief({
            description,
            additionalRequirements,
            briefText,
            answers,
            companyId,
            userId: String(uid),
            projectId: project.projectId,
        });

        return res.send({
            status: true,
            data: { brief, coverage },
            brief,
            coverage,
            tokensUsed: usage.totalTokens,
            usage,
            model,
            provider,
        });
    } catch (error) {
        logger.error(`AIPG brief error: ${error && error.message ? error.message : error}`);
        const httpCode = llmErrorToHttpStatus(error);
        return sendError(res, httpCode, error && error.message ? error.message : 'Could not draft the brief. Please try again.');
    }
};

exports.execute = async (req, res) => {
    try {
        const uid = req.uid;
        if (!uid) return sendError(res, 401, 'Unauthorized');
        const companyId = resolveCompanyId(req);
        if (!companyId) return sendError(res, 403, 'Company access denied');

        const planId = req.body && req.body.planId;
        const stored = await storedPlan({ uid, companyId, planId });
        if (!stored) return planExpired(res);
        if (await isClaimed({ uid, planId })) return planInUse(res);
        let plan = JSON.parse(JSON.stringify(stored.plan));
        const { approvedBrief, assumptions } = stored;
        const guide = editedGuide(await storedGuide({ uid, companyId, planId }), req.body && req.body.edits);
        const withGuide = Boolean((approvedBrief && String(approvedBrief).trim()) || guide);

        const editsRaw = req.body && req.body.edits;
        if (editsRaw && typeof editsRaw === 'object') {
            plan = applyEdits(plan, editsRaw);
        }

        // Honour the privacy choice from step 1 once more, in case the user
        // toggled it after the plan was generated but before execute.
        if (plan && plan.project && typeof req.body.isPrivateSpace === 'boolean') {
            plan.project.isPrivateSpace = req.body.isPrivateSpace;
        }

        plan.rules = planAutomations.trimRules(plan.rules, plan.project).kept;
        delete plan.rulesDropped;

        // Always re-validate server-side — never trust a client-supplied plan.
        const reCheck = PlanSchema.safeParse(plan);
        if (!reCheck.success) {
            const issues = reCheck.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
            return sendError(res, 400, `Plan failed validation: ${issues}`);
        }
        plan = normalizePlanColors(reCheck.data);
        plan.views = planViews.trimViews(plan.views).kept;
        const board = planDashboard.trimDashboard(plan.dashboard).kept;
        if (board) plan.dashboard = board;
        else delete plan.dashboard;

        const locks = await planPicks.locksFor({ companyId, uid, plan: stored.plan });
        const picked = planPicks.narrow(plan, req.body && req.body.picks, { withGuide, locks });
        if (picked.error) return sendError(res, 400, picked.error);
        plan = picked.plan;

        // Applied *after* validation on purpose: `proposalId` is not in
        // ProjectSchema, so zod strips whatever the LLM emitted and only the
        // user's step-1 input reaches the project document.
        if (plan && plan.project) {
            const source = normaliseSource(req.body && req.body.source);
            if (!source) return sendError(res, 400, 'A project source is required (upwork, fiverr or other)');
            plan.project.source = source;
            plan.project.proposalId = cleanProposalId(req.body && req.body.proposalId);
            plan.project.proposalIdNumeric = numericProposalId(plan.project.proposalId);
            const proposalCheck = validateProposalId(source, plan.project.proposalId);
            if (!proposalCheck.valid) return sendError(res, 400, 'A proposal id is required for Upwork projects');
            // The review step's final selection wins; fall back to the model's
            // suggestion. Either way it is filtered against the company list.
            const requestedSkills = req.body && Array.isArray(req.body.skills)
                ? req.body.skills
                : plan.project.skills;
            plan.project.skills = await resolveProjectSkills(companyId, requestedSkills);
        }

        // Re-sanitize assignee ids against the current company membership in
        // case roster changed since /plan was called. While the roster is
        // loaded, resolve the current user's display name from `uid` so every
        // AI-generated activity-log entry (project / task / estimate) is
        // attributed to the real person who triggered the run — matching the
        // manual flow — instead of a generic label.
        let currentUserName = '';
        let allowed = new Set();
        try {
            const members = await loadActiveMembers(companyId);
            allowed = new Set(members.map((m) => String(m.id)));
            const me = members.find((m) => String(m.id) === String(uid));
            if (me && me.name) currentUserName = me.name;
        } catch (_e) { /* a roster that cannot be read names nobody */ }
        plan = sanitizeMemberIds(plan, allowed).plan;

        const userData = {
            id: String(uid),
            // Prefer the server-resolved roster name (authoritative current
            // user); fall back to a client-supplied name, then a generic label
            // only if the user genuinely can't be resolved.
            Employee_Name: currentUserName || (req.body && req.body.userName) || 'AlianHub AI',
            companyOwnerId: companyId,
        };

        const claim = { uid, planId, token: await claimPlan({ uid, planId }) };
        if (!claim.token) return (await storedPlan({ uid, companyId, planId })) ? planInUse(res) : planExpired(res);
        const jobId = token();

        // Reply right away with the jobId; client opens SSE on /execute/events/:jobId.
        res.send({ status: true, jobId });

        // Tiny delay so the client has time to attach the SSE listener before
        // we start emitting (otherwise an instant-success run can race).
        setTimeout(() => {
            keepClaimWhile(claim, orchestrator.executePlan({ plan, companyId, uid: String(uid), userData, jobId, approvedBrief, assumptions, guide, withGuideAgent: picked.withGuideAgent }))
                .then((out) => (out && out.ok ? forgetPlan(claim) : releasePlan(claim)))
                .catch((e) => {
                    logger.error(`AIPG execute error: ${e && e.message ? e.message : e}`);
                    return releasePlan(claim).catch(() => {});
                });
        }, 200);
    } catch (error) {
        logger.error(`AIPG execute outer error: ${error && error.message ? error.message : error}`);
        return sendError(res, 500, error && error.message ? error.message : 'Execute failed');
    }
};

const planExpired = (res) => res.status(410).send({ status: false, statusText: PLAN_EXPIRED, code: 'PLAN_EXPIRED' });
const planInUse = (res) => res.status(409).send({ status: false, statusText: PLAN_IN_USE, code: 'PLAN_IN_USE' });
const plansBusy = (res) => res.status(409).send({ status: false, statusText: PLANS_BUSY, code: 'PLANS_BUSY' });

/* The Guide's text is the person's to reword, or clear, before the project is made; the guide itself stays the server's. */
function editedGuide(guide, edits) {
    if (!guide) return null;
    if (!edits || typeof edits.guideMarkdown !== 'string') return guide;
    const markdown = edits.guideMarkdown.slice(0, MAX_GUIDE_MARKDOWN_CHARS);
    return { ...guide, markdown: markdown.trim() ? markdown : '' };
}

function applyEdits(plan, edits) {
    const next = JSON.parse(JSON.stringify(plan));
    if (edits.project) {
        if (typeof edits.project.ProjectName === 'string') next.project.ProjectName = edits.project.ProjectName.slice(0, 80);
        if (typeof edits.project.ProjectCode === 'string') next.project.ProjectCode = edits.project.ProjectCode.toUpperCase().slice(0, 6);
        if (typeof edits.project.description === 'string') next.project.description = edits.project.description.slice(0, 2000);
    }
    if (Array.isArray(edits.sprints) && Array.isArray(next.sprints)) {
        for (let i = 0; i < edits.sprints.length && i < next.sprints.length; i++) {
            const es = edits.sprints[i];
            if (!es) continue;
            if (typeof es.sprintName === 'string') next.sprints[i].sprintName = es.sprintName.slice(0, 80);
            if (Array.isArray(es.tasks)) {
                for (let k = 0; k < es.tasks.length && k < next.sprints[i].tasks.length; k++) {
                    const et = es.tasks[k];
                    if (!et) continue;
                    if (typeof et.TaskName === 'string') next.sprints[i].tasks[k].TaskName = et.TaskName.slice(0, 200);
                }
            }
        }
    }
    return next;
}

// ─── Tasks into an existing project (AHE-3777) ─────────────────────────
//
// Same engine as the project-plan flow (LLM provider, JSON-mode, repair
// pass, SSE), but generates sprints + tasks ONLY and persists them into an
// EXISTING project via orchestrator.executeTasksIntoProject. Mirrors
// callLlmForPlan / generatePlanForJob / exports.plan / exports.execute.

async function callLlmForTasksPlan({ project, additionalRequirements, briefText, members, clarifications, mode, targetSprintName, features, memory, companyId, userId }) {
    const provider = getProvider();
    const spend = { feature: FEATURES.PROJECT_TASKS, companyId, userId };
    const systemPrompt = buildTasksSystemPrompt();
    const userMessage = buildTasksUserMessage({ project, additionalRequirements, briefText, members, clarifications, mode, targetSprintName, features, memory });
    const ResponseSchema = tasksResponseSchemaForMode(mode);
    // Same generous ask as the plan stage — see the note there. This path needs
    // it more, not less: AI-Assist's sub-tasks option is the setting that
    // pushed output past the old limit in the first place.
    const maxTokens = Number(process.env.LLM_MAX_TOKENS_PLAN) || 262144;

    const firstAttempt = await provider.chat({
        systemPrompt,
        messages: [{ role: 'user', content: userMessage }],
        jsonMode: true,
        maxTokens,
        temperature: 0.4,
        spend,
    });
    if (firstAttempt.truncated) {
        const err = new Error(
            'The AI ran out of output token budget mid-plan. Raise LLM_MAX_TOKENS_PLAN '
            + `(currently ${maxTokens}) in your .env, or ask for fewer tasks.`,
        );
        err.code = 'LLM_TRUNCATED';
        throw err;
    }

    const tryValidate = (raw) => {
        const parsed = tryParseJson(raw);
        if (!parsed.ok) return { ok: false, error: `JSON parse failed: ${parsed.error}` };
        const result = ResponseSchema.safeParse(parsed.value);
        if (!result.success) {
            const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
            return { ok: false, error: issues };
        }
        return { ok: true, value: result.data };
    };

    let validated = tryValidate(firstAttempt.content);
    let usage = usageFromResult(firstAttempt);
    let repairAttempt = null;

    if (!validated.ok) {
        repairAttempt = await provider.chat({
            systemPrompt,
            messages: [
                { role: 'user', content: userMessage },
                { role: 'assistant', content: firstAttempt.content },
                { role: 'user', content: buildRepairPrompt(firstAttempt.content, validated.error) },
            ],
            jsonMode: true,
            maxTokens,
            temperature: 0.2,
            spend,
        });
        usage = addUsage(usage, usageFromResult(repairAttempt));
        if (repairAttempt.truncated) {
            const err = new Error(
                'The AI ran out of output token budget on the repair attempt. Raise '
                + `LLM_MAX_TOKENS_PLAN (currently ${maxTokens}) in your .env, or ask for fewer tasks.`,
            );
            err.code = 'LLM_TRUNCATED';
            throw err;
        }
        validated = tryValidate(repairAttempt.content);
        if (!validated.ok) {
            const err = new Error(`LLM output failed validation after repair: ${validated.error}`);
            err.code = 'LLM_INVALID_OUTPUT';
            err.details = validated.error;
            throw err;
        }
    }

    const modelId = (repairAttempt && repairAttempt.model) || firstAttempt.model || '';
    return {
        result: validated.value,
        usage: summarize(usage, modelId),
        provider: (provider && provider.name) || 'unknown',
        model: modelId || (provider && provider.name) || 'unknown',
    };
}

async function generateTasksPlanForJob({ jobId, uid, companyId, projectId, additionalRequirements, briefText, clarifications, mode, targetSprintName, features }) {
    const emit = (payload) => sseEmitter.emit(jobId, payload);
    try {
        emit({ event: 'progress', phase: 'plan', step: 'context', status: 'started' });
        const projectDoc = await orchestrator.loadProjectForTasks(companyId, projectId);
        if (!projectDoc) throw new Error('Project not found');

        const project = {
            ProjectName: projectDoc.ProjectName,
            description: projectDoc.description || '',
            taskStatusNames: (projectDoc.taskStatusData || []).map((s) => s.name).filter(Boolean),
            taskTypes: (projectDoc.taskTypeCounts || []).map((t) => ({ key: t.key, name: t.name })),
            sprintNames: await orchestrator.loadSprintNamesForProject(companyId, projectId, uid),
        };
        const members = await loadActiveMembers(companyId);
        const memory = await memoryStore.contextFor({ companyId, userId: String(uid), projectId });
        emit({ event: 'progress', phase: 'plan', step: 'context', status: 'done' });

        emit({ event: 'progress', phase: 'plan', step: 'ai', status: 'started' });
        const { result, usage, model, provider } = await callLlmForTasksPlan({
            project, additionalRequirements, briefText, members, clarifications, mode, targetSprintName, features, memory, companyId, userId: String(uid),
        });

        let plan = result.plan;
        const hasContent = plan && (
            (Array.isArray(plan.sprints) && plan.sprints.length)
            || (Array.isArray(plan.tasks) && plan.tasks.length)
        );
        if (!hasContent) {
            throw new Error('The AI did not return anything to create. Please try again.');
        }
        try {
            const allowed = new Set(members.map((m) => String(m.id)));
            plan = sanitizeTaskPlanMemberIds(plan, allowed).plan;
        } catch (_e) { /* leave as-is */ }

        const reCheck = tasksPlanSchemaForMode(mode).safeParse(plan);
        if (!reCheck.success) {
            const issues = reCheck.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
            throw new Error(`Plan failed final validation: ${issues}`);
        }
        plan = reCheck.data;

        const planId = await rememberTasksPlan({ uid, companyId, projectId, mode, plan });

        emit({
            event: 'complete',
            phase: 'plan',
            status: true,
            needsClarification: false,
            planId,
            projectId: String(projectId),
            plan,
            tokensUsed: usage.totalTokens,
            usage,
            provider,
            model,
        });
    } catch (error) {
        logger.error(`AIPG tasks-plan job error: ${error && error.message ? error.message : error}`);
        emit({
            event: 'error',
            phase: 'plan',
            error: error && error.message ? error.message : 'Task generation failed. Please try again.',
            code: error && error.code ? error.code : undefined,
        });
    }
}

exports.tasksPlan = async (req, res) => {
    if (!isAnyProviderConfigured()) {
        return sendError(res, 503, 'AI provider is not configured');
    }
    try {
        const uid = req.uid;
        if (!uid) return sendError(res, 401, 'Unauthorized');
        const companyId = resolveCompanyId(req);
        if (!companyId) return sendError(res, 403, 'Company access denied');

        const projectId = String((req.params && req.params.projectId) || '').trim();
        if (!OBJECT_ID_PATTERN.test(projectId)) return sendError(res, 400, 'Valid projectId required');

        const mode = normalizeTasksMode(req.body && req.body.mode);
        if (!(await guardTaskTarget(res, { companyId, uid, projectId, mode }))) return;

        const additionalRequirements = String((req.body && req.body.additionalRequirements) || '').trim().slice(0, 2000);
        let briefText = '';
        if (req.body && req.body.briefId) {
            const stash = await storedBrief(uid, req.body.briefId);
            if (stash && stash.companyId === companyId) briefText = stash.text;
        }
        const clarifications = sanitizeClarifications(req.body && req.body.clarifications);
        const targetSprintName = String((req.body && req.body.targetSprintName) || '').trim().slice(0, 80);
        const features = (req.body && typeof req.body.features === 'object' && req.body.features) || {};

        const jobId = token();
        res.send({ status: true, jobId, queued: true });

        setTimeout(() => {
            generateTasksPlanForJob({
                jobId, uid, companyId, projectId, additionalRequirements, briefText, clarifications, mode, targetSprintName, features,
            }).catch((error) => {
                logger.error(`AIPG tasks-plan job outer error: ${error && error.message ? error.message : error}`);
                sseEmitter.emit(jobId, {
                    event: 'error',
                    phase: 'plan',
                    error: error && error.message ? error.message : 'Task generation failed. Please try again.',
                });
            });
        }, 200);
        return;
    } catch (error) {
        logger.error(`AIPG tasksPlan error: ${error && error.message ? error.message : error}`);
        const httpCode = llmErrorToHttpStatus(error);
        return sendError(res, httpCode, error && error.message ? error.message : 'Task generation failed. Please try again.');
    }
};

exports.tasksExecute = async (req, res) => {
    try {
        const uid = req.uid;
        if (!uid) return sendError(res, 401, 'Unauthorized');
        const companyId = resolveCompanyId(req);
        if (!companyId) return sendError(res, 403, 'Company access denied');

        const projectId = String((req.params && req.params.projectId) || '').trim();
        if (!OBJECT_ID_PATTERN.test(projectId)) return sendError(res, 400, 'Valid projectId required');

        const mode = normalizeTasksMode(req.body && req.body.mode);
        const targetSprintId = String((req.body && req.body.targetSprintId) || '').trim();
        // Tasks-only mode appends into an existing sprint — that target is required.
        if (mode === 'tasks' && !OBJECT_ID_PATTERN.test(targetSprintId)) {
            return sendError(res, 400, 'targetSprintId required for tasks mode');
        }

        if (!(await guardTaskTarget(res, { companyId, uid, projectId, mode }))) return;

        const planId = req.body && req.body.planId;
        const stored = await storedTasksPlan({ uid, companyId, projectId, planId });
        if (!stored) return planExpired(res);
        if (stored.mode !== mode) return sendError(res, 400, 'mode does not match the generated plan');
        if (await isClaimed({ uid, planId, kind: 'tasksplan' })) return planInUse(res);
        const keep = req.body && req.body.keep;
        if (!Array.isArray(keep)) return sendError(res, 400, 'keep must be a list of item places');
        const reCheck = tasksPlanSchemaForMode(mode).safeParse(keptTaskPlan(stored.plan, mode, keep));
        if (!reCheck.success) return sendError(res, 400, 'Keep at least one item of the plan.');
        let plan = reCheck.data;

        let currentUserName = '';
        let allowed = new Set();
        try {
            const members = await loadActiveMembers(companyId);
            allowed = new Set(members.map((m) => String(m.id)));
            const me = members.find((m) => String(m.id) === String(uid));
            if (me && me.name) currentUserName = me.name;
        } catch (_e) { /* a roster that cannot be read names nobody */ }
        plan = sanitizeTaskPlanMemberIds(plan, allowed).plan;

        const userData = {
            id: String(uid),
            Employee_Name: currentUserName || (req.body && req.body.userName) || 'AlianHub AI',
            companyOwnerId: companyId,
        };

        const claim = { uid, planId, kind: 'tasksplan', token: await claimPlan({ uid, planId, kind: 'tasksplan' }) };
        if (!claim.token) return (await storedTasksPlan({ uid, companyId, projectId, planId })) ? planInUse(res) : planExpired(res);
        const jobId = token();
        res.send({ status: true, jobId });

        setTimeout(() => {
            keepClaimWhile(claim, orchestrator.executeTasksIntoProject({ tasksPlan: plan, projectId, companyId, uid: String(uid), userData, jobId, mode, targetSprintId }))
                .then((out) => (out && out.ok ? forgetTasksPlan(claim) : releasePlan(claim)))
                .catch((e) => {
                    logger.error(`AIPG tasksExecute error: ${e && e.message ? e.message : e}`);
                    return releasePlan(claim).catch(() => {});
                });
        }, 200);
    } catch (error) {
        logger.error(`AIPG tasksExecute outer error: ${error && error.message ? error.message : error}`);
        return sendError(res, 500, error && error.message ? error.message : 'Execute failed');
    }
};

/* `keep` names the items to make, by place: tasks counted across the lists in order, or lists in sprints mode.
 * Links, epics and fields stay only where a kept task names them. */
function keptTaskPlan(plan, mode, keep) {
    const copy = JSON.parse(JSON.stringify(plan));
    const places = new Set(keep.filter((at) => Number.isInteger(at) && at >= 0));
    if (mode === 'sprints') return { ...copy, sprints: (copy.sprints || []).filter((sprint, at) => places.has(at)) };
    let narrowed;
    if (mode === 'tasks') {
        narrowed = { ...copy, tasks: (copy.tasks || []).filter((task, at) => places.has(at)) };
    } else {
        let flat = 0;
        const sprints = (copy.sprints || [])
            .map((sprint) => ({ ...sprint, tasks: (sprint.tasks || []).filter(() => places.has(flat++)) }))
            .filter((sprint) => sprint.tasks.length);
        narrowed = { ...copy, sprints };
    }
    const tasks = mode === 'tasks' ? narrowed.tasks : narrowed.sprints.flatMap((sprint) => sprint.tasks);
    const refs = new Set(tasks.map((task) => task.ref).filter(Boolean));
    const epics = new Set(tasks.map((task) => task.epicRef).filter(Boolean));
    const fields = new Set(tasks.flatMap((task) => (task.fieldValues || []).map((value) => value.fieldRef)));
    if (Array.isArray(narrowed.links)) narrowed.links = narrowed.links.filter((link) => refs.has(link.from) && refs.has(link.to));
    if (Array.isArray(narrowed.epics)) narrowed.epics = narrowed.epics.filter((epic) => epics.has(epic.ref));
    if (Array.isArray(narrowed.customFields)) narrowed.customFields = narrowed.customFields.filter((field) => fields.has(field.ref));
    return narrowed;
}

exports.events = (req, res) => sseEmitter.handleEvents(req, res);
exports.loadActiveMembers = loadActiveMembers;
