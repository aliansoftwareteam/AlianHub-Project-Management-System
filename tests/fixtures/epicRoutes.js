/* Calls the Epics routes, guards included, the way Express would, for tests that mock the database with fakeMongo. */
const routesOf = (modulePath) => {
    const table = {};
    const register = (method) => (path, ...handlers) => { table[`${method} ${path}`] = handlers; };
    require(modulePath).init({ get: register('GET'), post: register('POST'), put: register('PUT'), patch: register('PATCH'), delete: register('DELETE'), use: register('USE') });
    return table;
};

const response = () => {
    const res = { statusCode: 200, body: undefined };
    res.status = jest.fn((code) => { res.statusCode = code; return res; });
    res.json = jest.fn((body) => { res.body = body; return res; });
    res.send = res.json;
    return res;
};

const epicCaller = ({ companyId, uid }) => async (path, { body = {}, params = {}, query = {}, as = uid, company = companyId } = {}) => {
    const res = response();
    for (const handler of routesOf('../../Modules/Epics/routes')[path]) {
        let advanced = false;
        // eslint-disable-next-line no-await-in-loop
        await handler({ uid: as, params, body, query, headers: { companyid: company } }, res, () => { advanced = true; });
        if (!advanced) break;
    }
    return res;
};

module.exports = { epicCaller };
