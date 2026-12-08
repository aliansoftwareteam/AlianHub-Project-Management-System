const routes = require('./routes');
const updateChecker = require('./updateChecker');

exports.init = (app) => {
    routes.init(app);
    updateChecker.startPeriodicCheck();
    updateChecker.scheduleStartupCheck();
};
