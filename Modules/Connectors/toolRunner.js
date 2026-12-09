const crypto = require('crypto');
const argsSchema = require('../Mcp/argsSchema');
const taint = require('../Agents/taint');
const egressContext = require('../Agents/engine/egressContext');
const agentFetch = require('../Agents/engine/agentFetch');
const limits = require('../Agents/connectors/readLimits');
const connections = require('./resolveConnection');
const endpoint = require('./endpoint');
const tools = require('./tools');
const quotas = require('./quotas');
const rateLimits = require('./rateLimits');
const health = require('./health');
const callAudit = require('./callAudit');
const providerApi = require('./providerApi');
const mcpClient = require('./mcpClient');
const connectionTools = require('./connectionTools');
const toolPermissions = require('./toolPermissions');

const VIA = Object.freeze({ AGENT: 'agent', MCP: 'mcp', CHAT: 'chat', APPROVED: 'approved' });
const STATE = Object.freeze({ PENDING: 'pending', APPLIED: 'applied', FAILED: 'failed', REFUSED: 'refused' });
const TIMEOUT_MS = 10000;
const MAX_BYTES = 512 * 1024;
const TOKEN_FAILURES = Object.freeze(['refresh_failed', 'token_unavailable']);

const refusal = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code, deterministic: true });

const MESSAGES = Object.freeze({
    not_connected: (name) => `Connect ${name} on Connectors first, then ask again.`,
    not_member: () => 'This is not available to you.',
    broken: (name) => `${name} is no longer accepting your connection. Reconnect ${name} on Connectors, then ask again.`,
    provider_off: (name) => `${name} is not switched on here.`,
    role_blocked: (name) => `Your admin does not allow your role to use ${name}, so it was not used.`,
    approval_needed: (name) => `An admin has to approve your request to connect ${name} before it can be used.`,
});

const spoken = (tool, companyId, userId) => async (e) => {
    if (!e || e.name !== 'ConnectorError' || !MESSAGES[e.code]) throw e;
    if (e.code === 'broken') await health.tellBroken(companyId, userId, tool.provider, tool.definition.name);
    throw refusal(e.code, MESSAGES[e.code](tool.definition.name));
};

const connectionOf = (tool, companyId, userId) => connections.resolveConnection({ companyId: String(companyId), userId: String(userId), provider: tool.provider }).catch(spoken(tool, companyId, userId));

/* One audit row for every call, and the connection's health once the provider was reached. `trace` is filled in as the
 * call goes, so a refusal says how far it got. */
const tracked = async (entry, work) => {
    const { companyId } = entry;
    const trace = { connectionId: '', called: false, chars: 0 };
    try {
        const out = await work(trace);
        callAudit.record(companyId, { ...entry, ...trace, state: STATE.APPLIED });
        if (trace.called) await health.noteUse(companyId, trace.connectionId);
        return out;
    } catch (error) {
        const reason = String((error && error.code) || 'error');
        callAudit.record(companyId, { ...entry, ...trace, state: trace.called ? STATE.FAILED : STATE.REFUSED, reason });
        if (trace.called) await health.noteFailure(companyId, trace.connectionId, reason);
        else if (TOKEN_FAILURES.includes(reason)) await health.noteTokenFailure(companyId, trace.connectionId, reason);
        throw error;
    }
};

const REFUSAL_REASON_MAX = 200;

const busy = (tool, until) => Object.assign(refusal('provider_busy', `${tool.definition.name} asked to wait, so nothing goes to it until ${until.toISOString()}.`), { retryAt: until });

const refuseWhileHeld = async (tool, companyId, connection) => {
    const until = await rateLimits.heldUntil(companyId, connection.connectionId);
    if (until) throw busy(tool, until);
};

/* The token is fetched here for one header of one call, and a provider's "slow down" holds the connection for the next one. */
const callProvider = async ({ tool, companyId, userId, connection, trace }, url, options) => {
    const token = await connection.getAccessToken().catch(spoken(tool, companyId, userId));
    trace.called = true;
    const res = await agentFetch.callApi(url, { ...options, token, hosts: tool.definition.egressHosts, timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES });
    if (rateLimits.isRateLimited(tool.definition, res)) throw busy(tool, await rateLimits.hold(companyId, connection.connectionId, res));
    return res;
};

/* What the provider sent is data for the model, never markup or control characters. */
// eslint-disable-next-line no-control-regex
const plain = (value) => String(value === undefined || value === null ? '' : value).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();

const FIELD_MAX = 200;

/* A read may hand a skill a few named values besides its text (the Slack channel it read, to post back to). */
const fieldsOf = (tool, given) => Object.fromEntries((tool.fields || []).map((name) => {
    const value = given && given[name];
    return [name, Number.isFinite(value) ? value : plain(value).slice(0, FIELD_MAX)];
}));

const runs = () => require('../Agents/runs');

/* The read is pushed onto the run before the provider is called and counts from then on, failed or not, so an agent
 * cannot retry past the cap. Only the reads ahead of it in the array decide, so two reads racing in one run cannot
 * both take the last call. A pending read holds the most it may take until it is settled. Every connector shares
 * the run's caps; a refused read took nothing in and does not count. */
const claimRunRead = async (companyId, runId, entry, maxChars) => {
    const slot = crypto.randomBytes(8).toString('hex');
    const run = await runs().patch(companyId, runId, {}, { $push: { connectorReads: { ...entry, slot, state: STATE.PENDING, chars: maxChars, at: new Date() } } });
    if (!run) throw refusal('run_required', 'This read does not belong to a run that can be found, so nothing was read.');
    const settle = (fields) => runs().settleConnectorRead(companyId, runId, slot, fields);
    const counted = (Array.isArray(run.connectorReads) ? run.connectorReads : []).filter((r) => r && r.state !== STATE.REFUSED);
    const ahead = counted.slice(0, counted.findIndex((r) => r.slot === slot));
    if (ahead.length >= limits.RUN.CALLS) {
        await settle({ state: STATE.REFUSED, reason: 'run_call_cap', chars: 0 });
        throw refusal('run_call_cap', `One run can read from connected apps at most ${limits.RUN.CALLS} times. Stop here and tell the person what you have.`);
    }
    const left = limits.RUN.CHARS - ahead.reduce((sum, r) => sum + (Number(r.chars) || 0), 0);
    if (left <= 0) {
        await settle({ state: STATE.REFUSED, reason: 'run_char_cap', chars: 0 });
        throw refusal('run_char_cap', `One run can take in at most ${limits.RUN.CHARS} characters from connected apps. Stop here and tell the person what you have.`);
    }
    return { settle, maxChars: Math.min(maxChars, left) };
};

/* safeFetch hands back any status, so a provider's refusal becomes an error here: a write must not be kept as a
 * delivery, and a read must not hand the model an error page as if it were the person's data. */
const accepted = async (call, res) => {
    const { definition } = call.tool;
    if (res.status < 200 || res.status >= 300) throw refusal('provider_refused', `${definition.name} answered ${res.status}, so this did not go through.`);
    let body = null;
    if (typeof definition.answerError === 'function') {
        try { body = JSON.parse(res.body); } catch (e) { throw refusal('provider_refused', `${definition.name} did not answer in a form that can be read, so this did not go through.`); }
    }
    const code = body ? providerApi.errorIn(definition, body) : '';
    if (!code) return res;
    if (providerApi.isGrantRefused(definition, code)) throw await brokenBy(call, code);
    throw refusal('provider_refused', `${definition.name} answered ${code}, so this did not go through.`);
};

/* The tool is handed a request function, never the token, which goes only to the provider's own hosts. A read tool can only GET. */
const requesterFor = (call) => async (url, { query } = {}) => accepted(call, await callProvider(call, url, { method: 'get', query }));

const writeRequesterFor = (call) => async (url, { method = 'post', query, json } = {}) => accepted(call, await callProvider(call, url, { method, query, json }));

const brokenBy = async (call, reason) => {
    const { definition } = call.tool;
    await connections.markBroken({ companyId: String(call.companyId), connectionId: call.connection.connectionId, reason });
    await health.tellBroken(call.companyId, call.userId, call.tool.provider, definition.name);
    return refusal('broken', MESSAGES.broken(definition.name));
};

/* An HTTP answer of the server becomes the same refusal an API provider's would: a rate limit holds the connection, a
 * refused token marks it broken, anything else fails this one call. A refusal from the review check passes as it is. */
const mcpRefusal = async (call, error) => {
    const { tool, companyId, connection } = call;
    const { name } = tool.definition;
    if (error && error.deterministic) return error;
    if (!(error && error.status)) return refusal('provider_refused', `${name} could not be reached, so this did not go through.`);
    const res = { status: error.status, headers: error.headers || {}, body: '' };
    if (rateLimits.isRateLimited(tool.definition, res)) return busy(tool, await rateLimits.hold(companyId, connection.connectionId, res));
    if (error.status === 401) return brokenBy(call, 'mcp_unauthorized');
    return refusal('provider_refused', `${name} answered ${error.status}, so this did not go through.`);
};

/* An MCP server often answers with its API's error as JSON inside JSON; the API's own sentence is the reason. */
const reasonIn = (text) => {
    let value = text;
    for (let depth = 0; depth < 3 && typeof value === 'string'; depth += 1) {
        try { value = JSON.parse(value); } catch (e) { return text; }
        if (!value || typeof value !== 'object') return text;
        if (typeof value.message === 'string' && value.message.trim()) return value.message;
        value = value.body;
    }
    return text;
};

/* An MCP tool is handed a caller of the server's tools, never the token. Only the tool it was defined with is sent. A
 * write's refusal carries the server's own reason, since only its owner reads it, on the approval card; a read's never
 * does, because a read's refusal reaches the model. */
const mcpCallerFor = (call, writing = false) => async (name, args) => {
    const { tool, companyId, userId, connection, trace } = call;
    if (name !== tool.mcp.tool) throw refusal('tool_off', `${tool.key} can only call ${tool.mcp.tool}.`);
    const checked = tool.live
        ? { live: true, onListed: (shape) => connectionTools.noteCalled({ companyId, connectionId: connection.connectionId, definition: tool.definition, tool: name, shape }) }
        : { shape: tool.mcp.shape };
    const token = await connection.getAccessToken().catch(spoken(tool, companyId, userId));
    const at = await endpoint.fixedOr(tool.definition, { companyId, connectionId: connection.connectionId }).catch((e) => {
        throw e && e.name === 'ConnectionError' ? refusal('provider_refused', e.message) : e;
    });
    trace.called = true;
    let result;
    try {
        result = await mcpClient.callTool({
            provider: tool.provider, url: at.url, hosts: at.hosts, token,
            name, args, ...checked, timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES,
        });
    } catch (error) {
        if (!tool.live && error && error.code === 'tool_changed') await require('./customReview').noteChanged({ companyId, definition: tool.definition, tool: name, shape: error.current });
        if (tool.live && error && error.code === 'tool_missing') await connectionTools.noteGone({ companyId, connectionId: connection.connectionId, tool: name });
        throw await mcpRefusal(call, error);
    }
    if (result && result.isError) {
        const said = writing ? plain(reasonIn(mcpClient.textOf(result))).replace(/\s+/g, ' ').slice(0, REFUSAL_REASON_MAX) : '';
        throw refusal('provider_refused', `${tool.definition.name} said this could not be done, so it did not go through.${said ? ` It said: ${said}` : ''}`);
    }
    return mcpClient.textOf(result);
};

const handedTo = (call, { write: writing = false } = {}) => (call.tool.mcp
    ? { connectionId: call.connection.connectionId, mcp: mcpCallerFor(call, writing) }
    : { connectionId: call.connection.connectionId, request: (writing ? writeRequesterFor : requesterFor)(call) });

const ownConnection = async (tool, companyId, userId, asked, threadId = '') => {
    const connection = await connectionOf(tool, companyId, userId);
    if (asked !== undefined && String(asked) !== String(connection.connectionId)) {
        throw refusal('not_connected', `This was filed on a connection that is not your current ${tool.definition.name} connection, so it was not sent. Ask for it again.`);
    }
    if (tool.scope && !(connection.scopes || []).includes(tool.scope)) {
        throw refusal('scope_missing', `Tick ${tool.product} on your ${tool.definition.name} connection in Connectors, then ask again.`);
    }
    const blocked = toolPermissions.permissionOf(tool, connection) === connectionTools.PERMISSION.BLOCKED;
    if (blocked && !(await toolPermissions.grantedInChat({ companyId, userId, tool, connectionId: connection.connectionId, via: VIA.CHAT, threadId }))) {
        throw refusal('tool_blocked', `You blocked this ${tool.definition.name} tool, so it was not used. Change it in AI › Customize › Connectors, then ask again.`);
    }
    return connection;
};

// A custom app's read has no approval card to wait on, so asking first means it is not run.
const needsApproval = (tool) => (tool.permissionKey
    ? refusal('tool_blocked', `You set this ${tool.definition.name} tool to Needs approval, and a custom app's read cannot ask yet, so it was not used.`)
    : refusal('needs_approval', `${tool.definition.name} asks its owner to approve ${tool.key} first, so file it as a proposal for its approval card.`));

/* A key no catalog tool has may name a tool a built-in MCP app's server lists for this member's connection. */
const liveTool = async ({ companyId, userId, via, key }) => {
    const { provider } = connectionTools.splitKey(key);
    const definition = connectionTools.liveDefinition(provider);
    if (!definition || !userId || !tools.providerOn(provider)) return null;
    const connection = await connectionOf({ provider, definition }, companyId, userId);
    return connectionTools.toolFor({ companyId, userId, connectionId: connection.connectionId, key, agent: via === VIA.AGENT });
};

/* The stored params keep the connection's id, so a later send through any other is refused. */
// A read reaches here only as an approved Needs-approval read (writes.js), so it is sent like a write, once.
const admitWrite = async ({ companyId, userId, key, input = {}, threadId = '' }) => {
    if (!userId) throw refusal('no_person', 'This write names no person, so no connection can be used.');
    const generic = tools.get(key) || await liveTool({ companyId, userId, via: VIA.APPROVED, key });
    if (!generic || (generic.custom && generic.kind !== tools.KIND.WRITE) || !tools.isOn(generic)) throw refusal('tool_off', `${key} is not available here.`);
    const { connectionId: asked, ...given } = input || {};
    const problem = argsSchema.problemIn(generic.input, given);
    if (problem) throw refusal('bad_input', `${key}: ${problem}`);
    const { tool, args } = await tools.bound(generic, { companyId, input: given });
    const connection = await ownConnection(tool, companyId, userId, asked, threadId);
    return { tool, args, connection, params: { ...args, connectionId: String(connection.connectionId) } };
};

/* `beforeSend` runs once the write is admitted and nothing holds the provider back, so a refusal costs its caller nothing. */
const write = ({ companyId, userId, key, params = {}, threadId = '', beforeSend = async () => {} }) => tracked(
    { companyId, userId, via: VIA.APPROVED, key, tool: tools.get(key), phase: callAudit.PHASE.SEND, input: params },
    async (trace) => {
        const { tool, args, connection } = await admitWrite({ companyId, userId, key, input: params, threadId });
        trace.connectionId = connection.connectionId;
        await refuseWhileHeld(tool, companyId, connection);
        await beforeSend();
        const raw = await egressContext.run(
            { companyId: String(companyId), actor: String(userId) },
            () => tool.run({ input: args, connection: handedTo({ tool, companyId, userId, connection, trace }, { write: tool.kind === tools.KIND.WRITE }), caps: { ...tool.caps } }),
        );
        const answered = raw && typeof raw === 'object' ? raw : { text: raw };
        const text = plain(answered.text).slice(0, tool.caps.maxChars);
        trace.chars = text.length;
        return { text, connectionId: String(connection.connectionId) };
    },
);

/* The list of a workspace's reviewed custom tools reaches no app, so it takes no connection, quota or run read; it
 * still marks the run, since the words in it began as a server's own. */
const localRead = async ({ tool, companyId, userId, via }) => {
    const whole = plain(await tool.list({ companyId: String(companyId), userId: String(userId) }));
    const text = whole.slice(0, tool.caps.maxChars);
    const source = taint.connector(tool.provider, taint.hashed(`${tool.key}:${companyId}`));
    if (via === VIA.AGENT) egressContext.noteConnectorRead(tool.provider);
    else taint.note(source);
    return { text, chars: text.length, truncated: whole.length > text.length, taint: [source] };
};

/* A ticked tool the app no longer offers is refused with the tick named, so the agent's owner knows what to remove. */
const ticked = async (work, key, agentConnectors) => {
    const agents = require('../Agents/agentConnectors');
    let tool;
    try {
        tool = await work();
    } catch (error) {
        if (error && error.code === 'tool_missing') throw refusal('tool_missing', agents.missingReason(key));
        throw error;
    }
    const removedFromCatalog = !tool && agents.isTicked(agentConnectors, key) && !connectionTools.liveDefinition(connectionTools.splitKey(key).provider);
    if (removedFromCatalog) throw refusal('tool_missing', agents.missingReason(key, { everyone: true }));
    return tool;
};

/* An agent's read is refused unless the agent has the tool ticked, before any app is asked; `agentConnectors` left
 * out ticks nothing. `threadId` is the Ask thread a chat read belongs to, for "Allow for this chat". */
const readAdmitted = async ({ companyId, userId, via, runId, callerId, agentConnectors, key, input, threadId }, trace) => {
    const byAgent = via === VIA.AGENT;
    const notTicked = byAgent ? require('../Agents/agentConnectors').refusalFor(agentConnectors, key) : '';
    if (notTicked) throw refusal('agent_not_allowed', notTicked);
    const found = async () => tools.get(key) || liveTool({ companyId, userId, via, key });
    const generic = byAgent && userId ? await ticked(found, key, agentConnectors) : await found();
    // A write is sent only through admitWrite, after its owner approved it; here it would skip the card and the write quota.
    if (!generic || generic.kind !== tools.KIND.READ || !tools.isOn(generic)) throw refusal('tool_off', `${key} is not available here.`);
    if (!userId) throw refusal('no_person', 'This read names no person, so no connection can be used.');
    const { connectionId: asked, ...given } = input || {};
    const problem = argsSchema.problemIn(generic.input, given);
    if (problem) throw refusal('bad_input', `${key}: ${problem}`);
    if (byAgent && !runId) throw refusal('run_required', 'A connected app can be read only while an agent is running.');
    if (generic.local) {
        const out = await localRead({ tool: generic, companyId, userId, via });
        trace.chars = out.chars;
        return out;
    }
    const { tool, args } = await tools.bound(generic, { companyId, input: given });

    const connection = await ownConnection(tool, companyId, userId, asked, via === VIA.CHAT ? threadId : '');
    trace.connectionId = connection.connectionId;
    const decided = await toolPermissions.decide({ companyId, userId, tool, connection, via, threadId });
    if (decided === toolPermissions.DECISION.APPROVAL) throw needsApproval(tool);
    await refuseWhileHeld(tool, companyId, connection);

    const quota = await quotas.claimRead(companyId, { connectionId: connection.connectionId, userId, actor: { type: via, id: callerId } });
    let claim = null;
    if (via === VIA.AGENT) {
        try {
            claim = await claimRunRead(companyId, runId, { action: key, connector: tool.provider, connectionId: String(connection.connectionId) }, tool.caps.maxChars);
        } catch (error) {
            await quota.release();
            throw error;
        }
    }
    const maxChars = claim ? claim.maxChars : tool.caps.maxChars;
    let raw;
    try {
        raw = await egressContext.run(
            { companyId: String(companyId), actor: String(userId) },
            () => tool.run({ input: args, connection: handedTo({ tool, companyId, userId, connection, trace }), caps: { maxItems: tool.caps.maxItems, maxChars } }),
        );
    } catch (error) {
        if (claim) await claim.settle({ state: STATE.FAILED, chars: 0 });
        if (!trace.called) await quota.release();
        throw error;
    }
    const answered = raw && typeof raw === 'object' ? raw : { text: raw };
    const whole = plain(answered.text);
    const text = whole.slice(0, maxChars);
    const source = taint.connector(tool.provider, taint.hashed(`${key}:${JSON.stringify(args)}`));

    if (claim) {
        await claim.settle({ state: STATE.APPLIED, chars: text.length });
        egressContext.noteConnectorRead(tool.provider);
    } else {
        taint.note(source);
    }
    trace.chars = text.length;
    return { ...fieldsOf(tool, answered.fields), text, chars: text.length, truncated: whole.length > text.length, taint: [source] };
};

/* `callerId` is the agent on a run, the AI client over MCP and Ask in the AI chat: what the usage row and the audit row name besides the person. */
const read = ({ companyId, userId, via, runId = null, callerId = '', agentConnectors, key, input = {}, threadId = '' }) => tracked(
    { companyId, userId, via, callerId, runId, key, tool: tools.get(key), phase: callAudit.PHASE.READ, input },
    (trace) => readAdmitted({ companyId, userId, via, runId, callerId, agentConnectors, key, input, threadId }, trace),
);

module.exports = { VIA, STATE, MESSAGES, read, admitWrite, write, plain, connectionOf, liveTool };
