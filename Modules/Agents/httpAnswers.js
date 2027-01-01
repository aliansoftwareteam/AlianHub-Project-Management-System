const { tenantOf } = require('../../Config/tenant');
const logger = require('../../Config/loggerConfig');

const fail = (res, statusText, code, extra = {}) => res.status(code || 400).send({ status: false, statusText, message: statusText, ...extra });

/* Makes handlers that are given the caller's workspace; `broken` is what the person reads when one of them throws. */
const handlerOf = (broken) => (name, body) => async (req, res) => {
    let companyId;
    try {
        companyId = tenantOf(req);
    } catch (error) {
        return fail(res, error.message, error.statusCode || 403);
    }
    try {
        return await body(req, res, companyId);
    } catch (e) {
        logger.error(`${name}: ${e.message}`);
        return fail(res, broken, 500);
    }
};

/* What another handler answers the same caller, as { code, body }, for a change that must keep that handler's own rules.
 * The request is built on the caller's, not copied from it: Express reads the headers and the ip from its prototype. */
const answerOf = async (handler, req, changes) => {
    const answer = { code: 200, body: null };
    const res = {
        status(code) { answer.code = code; return res; },
        send(body) { answer.body = body; return res; },
        json(body) { answer.body = body; return res; },
    };
    await handler(Object.assign(Object.create(req), changes), res);
    return answer;
};

module.exports = { fail, handlerOf, answerOf };
