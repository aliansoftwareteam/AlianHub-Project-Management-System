const { SCHEMA_TYPE } = require('../../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../../utils/mongo-handler/mongoQueries');
const pluginData = require('./pluginData');

function hasPermission(plugin, required) {
    return (plugin.permissions || []).includes(required);
}

/* `uid` is the person the call is made for; personal data belongs to them. */
function createPluginApi(companyId, plugin, { uid } = {}) {
    const assert = (perm) => {
        if (!hasPermission(plugin, perm)) {
            throw Object.assign(new Error(`Plugin "${plugin.pluginId}" lacks permission: ${perm}`), { statusCode: 403, code: 'permission_denied' });
        }
    };

    const find = (type, query, projection, options) => MongoDbCrudOpration(companyId, {
        type,
        data: projection ? [query, projection, options] : [query],
    }, 'find');

    return {
        pluginId: plugin.pluginId,

        async getTasks(query = {}, projection, options) {
            assert('tasks:read');
            return find(SCHEMA_TYPE.TASKS, query, projection, options);
        },

        async getProjects(query = {}, projection, options) {
            assert('projects:read');
            return find(SCHEMA_TYPE.PROJECTS, query, projection, options);
        },

        async getUsers(query = {}, projection, options) {
            assert('users:read');
            return find(SCHEMA_TYPE.COMPANY_USERS, query, projection, options);
        },

        async getComments(query = {}, projection, options) {
            assert('comments:read');
            return find(SCHEMA_TYPE.COMMENTS, query, projection, options);
        },

        async getSettings(query = {}, projection, options) {
            assert('settings:read');
            return find(SCHEMA_TYPE.SETTINGS, query, projection, options);
        },

        getConfig() {
            return plugin.config || {};
        },

        async getData({ key, scope } = {}) {
            assert('data:read');
            return pluginData.getData({ companyId, uid, pluginId: plugin.pluginId, key, scope });
        },

        async listData({ scope, prefix } = {}) {
            assert('data:read');
            return pluginData.listData({ companyId, uid, pluginId: plugin.pluginId, scope, prefix });
        },

        async setData({ key, value, scope } = {}) {
            assert('data:write');
            return pluginData.setData({ companyId, uid, pluginId: plugin.pluginId, key, value, scope });
        },

        async deleteData({ key, scope } = {}) {
            assert('data:write');
            return pluginData.deleteData({ companyId, uid, pluginId: plugin.pluginId, key, scope });
        },
    };
}

module.exports = { createPluginApi, hasPermission };
