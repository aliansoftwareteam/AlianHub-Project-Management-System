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
    };
}

module.exports = { createPluginApi, hasPermission };
