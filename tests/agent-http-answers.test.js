jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() }));

const logger = require('../Config/loggerConfig');
const { fail, handlerOf, answerOf } = require('../Modules/Agents/httpAnswers');

const WORKSPACE = 'a'.repeat(24);
const OTHER = 'b'.repeat(24);

const response = () => {
    const res = { code: 200, body: null };
    res.status = (code) => { res.code = code; return res; };
    res.send = (body) => { res.body = body; return res; };
    return res;
};

const request = (over = {}) => ({ headers: { companyid: WORKSPACE }, aud: WORKSPACE, params: {}, query: {}, body: {}, ...over });

describe('fail', () => {
    it('answers with the code, the words twice and what else the app reads', () => {
        const res = response();
        fail(res, 'Not here.', 404, { code: 'gone' });
        expect(res).toMatchObject({ code: 404, body: { status: false, statusText: 'Not here.', message: 'Not here.', code: 'gone' } });
    });

    it('answers 400 when no code is given', () => {
        const res = response();
        fail(res, 'Say it again.');
        expect(res.code).toBe(400);
    });
});

describe('handlerOf', () => {
    const handle = handlerOf('The thing could not be read.');

    it('gives the handler the caller\'s workspace', async () => {
        const body = jest.fn(async (req, res) => res.send({ status: true }));
        const req = request();
        const res = response();
        await handle('readThing', body)(req, res);
        expect(body).toHaveBeenCalledWith(req, res, WORKSPACE);
        expect(res.body).toEqual({ status: true });
    });

    it('refuses a workspace the caller is not in, and one that is not named', async () => {
        const body = jest.fn();
        for (const over of [{ headers: { companyid: OTHER } }, { headers: {} }]) {
            const res = response();
            // eslint-disable-next-line no-await-in-loop
            await handle('readThing', body)(request(over), res);
            expect(res).toMatchObject({ code: 403, body: { status: false } });
        }
        expect(body).not.toHaveBeenCalled();
    });

    it('answers its own words when the handler throws, and logs the reason', async () => {
        const res = response();
        await handle('readThing', async () => { throw new Error('the database is away'); })(request(), res);
        expect(res).toMatchObject({ code: 500, body: { status: false, statusText: 'The thing could not be read.' } });
        expect(logger.error).toHaveBeenCalledWith('readThing: the database is away');
    });
});

describe('answerOf', () => {
    it('gives back what the other handler answered, with its code', async () => {
        const handler = async (req, res) => res.status(409).send({ status: false, statusText: `No ${req.body.name}.` });
        expect(await answerOf(handler, request(), { body: { name: 'pen' } })).toEqual({ code: 409, body: { status: false, statusText: 'No pen.' } });
        expect(await answerOf(async (req, res) => res.json({ status: true }), request(), {})).toEqual({ code: 200, body: { status: true } });
    });

    it('keeps what Express reads from the request\'s prototype, and leaves the caller\'s request as it was', async () => {
        const req = Object.assign(Object.create({ get ip() { return '10.0.0.9'; } }), request({ body: { name: 'team' }, uid: 'u1' }));
        const seen = {};
        await answerOf(async (inner, res) => { Object.assign(seen, { ip: inner.ip, uid: inner.uid, body: inner.body, companyid: inner.headers.companyid }); res.send({}); }, req, { body: { name: 'agent' } });
        expect(seen).toEqual({ ip: '10.0.0.9', uid: 'u1', body: { name: 'agent' }, companyid: WORKSPACE });
        expect(req.body).toEqual({ name: 'team' });
    });
});
