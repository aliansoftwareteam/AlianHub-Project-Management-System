const routes = require('./routes');
const { scheduleStartupPing } = require('./ping');

exports.init = (app) => {
    routes.init(app);
    scheduleStartupPing();
};
