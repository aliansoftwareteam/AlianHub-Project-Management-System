const routes = require('./routes');
const pluginHooks = require('./helpers/pluginHooks');

exports.init = (app) => {
    routes.init(app);
    pluginHooks.start();
};
