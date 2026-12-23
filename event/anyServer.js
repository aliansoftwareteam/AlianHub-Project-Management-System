const EventEmitter = require('events');
const socketEmitter = require('./socketEventEmitter');
const relay = require('../Config/cache/relay');

const TOPIC = 'event';

/* What another server of this install emitted. Only what tells the browsers connected here listens to it: a rule,
 * a webhook or a notice runs on the server that made the change, so it runs once. */
const fromOthers = new EventEmitter();
fromOthers.setMaxListeners(100);

const namesOf = (eventName, payload) => (payload && typeof payload === 'object' && typeof payload.module === 'string'
    ? [eventName, `${payload.module}:${eventName}`]
    : [eventName]);

socketEmitter.carry = (eventName, payload) => {
    if (!relay.isOn() || !namesOf(eventName, payload).some((name) => fromOthers.listenerCount(name))) return;
    relay.publish(TOPIC, { eventName, payload });
};

relay.on(TOPIC, ({ eventName, payload }) => {
    namesOf(eventName, payload).forEach((name) => fromOthers.emit(name, payload));
});

const onOtherServers = (eventName, handler) => fromOthers.on(eventName, handler);

const onAnyServer = (eventName, handler) => {
    socketEmitter.on(eventName, handler);
    onOtherServers(eventName, handler);
};

module.exports = { onAnyServer, onOtherServers };
