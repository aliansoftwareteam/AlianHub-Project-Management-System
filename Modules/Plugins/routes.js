const ctrl = require('./controller');
const registry = require('./controller/registry');
const projectToggle = require('./controller/projectToggle');
const bridge = require('./controller/bridge');
const hooks = require('./controller/hooks');
const widgets = require('./controller/widgets');
const data = require('./controller/data');
const reviews = require('./controller/reviews');
const errors = require('./controller/errors');
const { requireCompanyAdmin } = require('../../Config/permissionGuard');
const { requireInstanceAdmin } = require('../Instance/guard');
const { decidedByPerson } = require('../Agents/personDecides');

exports.init = (app) => {
    app.get('/api/v2/plugins', ctrl.list);
    app.get('/api/v2/plugins/:pluginId', ctrl.detail);
    app.post('/api/v2/plugins/install', requireCompanyAdmin(), ctrl.install);
    app.post('/api/v2/plugins/:pluginId/activate', requireCompanyAdmin(), ctrl.activate);
    app.post('/api/v2/plugins/:pluginId/deactivate', requireCompanyAdmin(), ctrl.deactivate);
    app.post('/api/v2/plugins/:pluginId/uninstall', requireCompanyAdmin(), ctrl.uninstall);
    app.put('/api/v2/plugins/:pluginId/config', requireCompanyAdmin(), ctrl.updateConfig);
    app.post('/api/v2/plugins/:pluginId/update', requireCompanyAdmin(), ctrl.update);
    app.post('/api/v2/plugins/:pluginId/bridge', bridge.call);
    app.get('/api/v2/plugins/:pluginId/hooks/history', requireCompanyAdmin(), hooks.history);
    app.post('/api/v2/plugins/:pluginId/hooks/test', requireCompanyAdmin(), hooks.test);
    app.get('/api/v2/plugins/:pluginId/hooks/secret', requireCompanyAdmin(), hooks.secret);
    app.get('/api/v2/plugins/:pluginId/widgets/:key/data', widgets.data);
    app.get('/api/v2/plugins/:pluginId/data', data.list);
    app.get('/api/v2/plugins/:pluginId/data/:key', data.get);
    app.put('/api/v2/plugins/:pluginId/data/:key', data.set);
    app.delete('/api/v2/plugins/:pluginId/data/:key', data.remove);
    app.post('/api/v2/plugins/:pluginId/errors', errors.report);
    app.get('/api/v2/plugins/:pluginId/reviews', reviews.list);
    // A review is one person's opinion, shown on every server, so no token or agent writes it for them.
    app.put('/api/v2/plugins/:pluginId/reviews', decidedByPerson('plugin.review'), reviews.save);
    app.delete('/api/v2/plugins/:pluginId/reviews', decidedByPerson('plugin.review'), reviews.remove);

    app.get('/api/v2/plugins/:pluginId/projects/:projectId', projectToggle.getProjectToggle);
    app.put('/api/v2/plugins/:pluginId/projects/:projectId', requireCompanyAdmin(), projectToggle.setProjectToggle);

    app.get('/api/v2/registry/plugins', registry.browse);
    app.get('/api/v2/registry/plugins/:id', registry.detail);
    app.get('/api/v2/registry/store', registry.store);
    // The catalog is shared by every company on the server, so only its owner may change it.
    app.post('/api/v2/registry/plugins', requireInstanceAdmin, registry.publish);
};
