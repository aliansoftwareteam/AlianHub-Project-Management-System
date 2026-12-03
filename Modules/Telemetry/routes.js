const ctrl = require('./controller');
const { requireInstanceAdmin } = require('../Instance/guard');

exports.init = (app) => {
    const admin = '/api/v2/instance/telemetry';
    app.use(admin, requireInstanceAdmin);
    app.get(`${admin}/status`, ctrl.status);
};
