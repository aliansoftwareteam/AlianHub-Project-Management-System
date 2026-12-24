const { findRoomsByPrefix } = require('../helper');
const { COMPANY_ROOM, inOrder, mayReceiveCompany, mayReceiveProject } = require('../roomAccess');
const socketEmitter = require('../../event/socketEventEmitter');

const EVENT = 'epicsChanged';
const OBJECT_ID = /^[a-f0-9]{24}$/i;

/* Only the project's id is sent, and only to a person who may open that project: an epic's name would tell
 * the others about work they cannot see. Each browser reads the project's epics again through the API. */
const relay = (change) => {
    const companyId = String((change && change.companyId) || '');
    const projectId = String((change && change.data && change.data.ProjectID) || '');
    if (!companyId || !OBJECT_ID.test(projectId)) return undefined;
    const room = `${COMPANY_ROOM}${companyId}`;
    if (!findRoomsByPrefix(room).length) return undefined;
    return inOrder(async () => {
        const entries = findRoomsByPrefix(room).filter((entry) => entry.socket && entry.socket.identity);
        const mayReceive = async ({ identity }) => (await mayReceiveCompany(identity, companyId)) && mayReceiveProject(identity, change, projectId);
        const allowed = await Promise.all(entries.map((entry) => mayReceive(entry.socket)));
        entries.forEach((entry, at) => {
            if (allowed[at] && entry.socket.rooms.has(entry.roomName)) entry.socket.emit(EVENT, { projectId });
        });
    });
};

['insert', 'update'].forEach((type) => socketEmitter.on(`epics:${type}`, relay));

module.exports = { EVENT, relay };
