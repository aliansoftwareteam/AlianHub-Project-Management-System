const { CID } = require('./accessWorld');

/* Calls a sprint route, guards included, the way Express would, for tests that mock the database with fakeMongo. */
const table = () => {
    const routes = {};
    const register = (method) => (path, ...handlers) => { routes[`${method} ${path}`] = handlers.flat(); };
    require('../../Modules/Sprints/routes').init({ get: register('GET'), post: register('POST'), put: register('PUT'), patch: register('PATCH'), delete: register('DELETE'), use: () => {} });
    return routes;
};

const callRoute = async (route, { as, body = {}, query = {}, caller = {} } = {}) => {
    const [method, path] = route.split(' ');
    const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(sent) { this.body = sent; return this; }, send(sent) { this.body = sent; return this; }, on() {} };
    const req = { uid: as, method, originalUrl: path, url: path, query, params: {}, headers: { companyid: CID }, aud: CID, ip: '1.1.1.1', body, ...caller };
    for (const handler of table()[route]) {
        let passed = false;
        // eslint-disable-next-line no-await-in-loop
        await handler(req, res, () => { passed = true; });
        if (!passed) break;
    }
    return res;
};

module.exports = { callRoute };
