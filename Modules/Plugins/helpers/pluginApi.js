const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');

function hasPermission(plugin, required) {
    return (plugin.permissions || []).includes(required);
}

function createPluginApi(companyId, plugin) {
    const assert = (perm) => {
        if (!hasPermission(plugin, perm)) {
            throw Object.assign(new Error(`Plugin "${plugin.pluginId}" lacks permission: ${perm}`), { statusCode: 403 });
        }
    };

    return {
        pluginId: plugin.pluginId,

        async getTasks(query = {}) {
            assert('tasks:read');
            return MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.TASKS,
                data: [query],
            }, 'find');
        },

        async getProjects(query = {}) {
            assert('projects:read');
            return MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.PROJECTS,
                data: [query],
            }, 'find');
        },

        async getUsers(query = {}) {
            assert('users:read');
            return MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.COMPANY_USERS,
                data: [query],
            }, 'find');
        },

        async getComments(query = {}) {
            assert('comments:read');
            return MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.COMMENTS,
                data: [query],
            }, 'find');
        },

        async getSettings(query = {}) {
            assert('settings:read');
            return MongoDbCrudOpration(companyId, {
                type: SCHEMA_TYPE.SETTINGS,
                data: [query],
            }, 'find');
        },

        getConfig() {
            return plugin.config || {};
        },
    };
}

module.exports = { createPluginApi, hasPermission };
