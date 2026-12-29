const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');

exports.getProjectToggle = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        const { pluginId, projectId } = req.params;

        const setting = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PLUGIN_SETTINGS,
            data: [{ pluginId, projectId }],
        }, 'findOne');

        return res.json({
            status: true,
            statusText: 'Plugin project setting fetched.',
            data: setting || { pluginId, projectId, enabled: true, config: {} },
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message });
    }
};

exports.setProjectToggle = async (req, res) => {
    try {
        const companyId = req.headers['companyid'];
        const { pluginId, projectId } = req.params;
        const { enabled } = req.body;

        const existing = await MongoDbCrudOpration(companyId, {
            type: SCHEMA_TYPE.PLUGIN_SETTINGS,
            data: [{ pluginId, projectId }],
        }, 'findOne');

        if (existing) {
            await MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.PLUGIN_SETTINGS,
                data: [{ pluginId, projectId }, { $set: { enabled: Boolean(enabled) } }],
            }, 'updateOne');
        } else {
            await MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.PLUGIN_SETTINGS,
                data: { pluginId, projectId, enabled: Boolean(enabled), config: {} },
            }, 'save');
        }

        const socketEmitter = require('../../../event/socketEventEmitter');
        socketEmitter.emit('update', {
            type: 'update',
            module: 'plugins',
            companyId: String(companyId),
            data: { action: 'project_toggled', pluginId, projectId, enabled: Boolean(enabled) },
        });

        return res.json({
            status: true,
            statusText: 'Plugin project setting updated.',
            data: { pluginId, projectId, enabled: Boolean(enabled) },
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ status: false, statusText: error.message });
    }
};
