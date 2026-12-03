const ctrl = require('./controller');
const registry = require('./controller/registry');

exports.init = (app) => {
    app.get('/api/v2/plugins', ctrl.list);
    app.get('/api/v2/plugins/:pluginId', ctrl.detail);
    app.post('/api/v2/plugins/install', ctrl.install);
    app.post('/api/v2/plugins/:pluginId/activate', ctrl.activate);
    app.post('/api/v2/plugins/:pluginId/deactivate', ctrl.deactivate);
    app.post('/api/v2/plugins/:pluginId/uninstall', ctrl.uninstall);
    app.put('/api/v2/plugins/:pluginId/config', ctrl.updateConfig);

    app.get('/api/v2/registry/plugins', registry.browse);
    app.get('/api/v2/registry/plugins/:id', registry.detail);
    app.post('/api/v2/registry/plugins', registry.publish);
};
