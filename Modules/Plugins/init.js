const routes = require('./routes');
const pluginHooks = require('./helpers/pluginHooks');
const store = require('./store');

exports.init = (app) => {
    routes.init(app);
    pluginHooks.start();
    store.start();
};
