const { toCompanyRoom } = require('../roomAccess');
const socketEmitter = require('../../event/socketEventEmitter');

const EVENT = 'pluginsChanged';

/* Every member can list the company's plugins, so the action and plugin id may go to the whole room; the
   plugin's config and a toggled project stay out, and each client reads the list again through the API. */
const relay = (change) => {
    const data = (change && change.data) || {};
    const pluginId = data.pluginId || (data.plugin && data.plugin.pluginId) || '';
    return toCompanyRoom(change && change.companyId, (entry) => entry.namespace.to(entry.roomName).emit(EVENT, { action: data.action || '', pluginId }));
};

socketEmitter.on('plugins:update', relay);

module.exports = { EVENT, relay };
