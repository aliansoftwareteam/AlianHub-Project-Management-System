const socketEmitter = require('../../event/socketEventEmitter');
const { onAnyServer } = require('../../event/anyServer');

const LIFECYCLE_EVENT = 'INSTANCE_LIFECYCLE_CHANGED';
const SUPPORT_EVENT = 'INSTANCE_SUPPORT_ACCESS_CHANGED';
const PLAN_EVENT = 'PLAN_UPDATED';

let everyone = null;

/* An instance-wide fact, so every signed-in socket hears it whatever company its namespace names. */
const relay = (event) => (payload) => {
    if (everyone) everyone.emit(event, payload);
};

onAnyServer(`instance:${LIFECYCLE_EVENT}`, relay(LIFECYCLE_EVENT));
onAnyServer(`instance:${SUPPORT_EVENT}`, relay(SUPPORT_EVENT));
onAnyServer(`instance:${PLAN_EVENT}`, relay(PLAN_EVENT));

const attach = (parentNamespace) => { everyone = parentNamespace; };

const broadcast = (event, payload) => socketEmitter.emit(`instance:${event}`, payload);

module.exports = { LIFECYCLE_EVENT, SUPPORT_EVENT, PLAN_EVENT, attach, broadcast };
