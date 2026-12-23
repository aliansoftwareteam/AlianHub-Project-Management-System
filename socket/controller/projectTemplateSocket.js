const { toCompanyRoom } = require('../roomAccess');
const { onAnyServer } = require('../../event/anyServer');

const EVENT = 'projectTemplatesChanged';

/* Only the fact of a change is sent; each client reads the list again through the API, which decides what it may see. */
const relay = (change) => toCompanyRoom(change && change.companyId, (entry) => entry.namespace.to(entry.roomName).emit(EVENT, { type: change.type }));

['insert', 'update', 'delete'].forEach((type) => onAnyServer(`projectSnapshots:${type}`, relay));

module.exports = { EVENT, relay };
