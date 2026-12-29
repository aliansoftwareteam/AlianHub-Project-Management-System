const { toCompanyRoom } = require('../roomAccess');
const socketEmitter = require('../../event/socketEventEmitter');

const EVENT = 'pluginsChanged';

/* Every member can list the company's plugins, so the action and plugin id may go to the whole room; the
   plugin's config and a toggled project stay out, and each client reads the list again through the API.
   A changed company data key goes too: every member can read that area through the app. */
const relay = (change) => {
    const data = (change && change.data) || {};
    const pluginId = data.pluginId || (data.plugin && data.plugin.pluginId) || '';
    const message = { action: data.action || '', pluginId };
    if (data.action === 'data_changed' && typeof data.key === 'string') message.key = data.key;
    return toCompanyRoom(change && change.companyId, (entry) => entry.namespace.to(entry.roomName).emit(EVENT, message));
};

socketEmitter.on('plugins:update', relay);

module.exports = { EVENT, relay };
