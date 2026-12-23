const relay = require('./relay');

/* Something a server keeps in its own memory for speed, changed on all of them at once: `apply` runs here and on
 * every other server of the install. A server that missed the message is right again when its copy expires. */
const acrossServers = (topic, apply) => {
    relay.on(topic, (args) => apply(...(args || [])));
    return (...args) => {
        const result = apply(...args);
        relay.publish(topic, args);
        return result;
    };
};

module.exports = { acrossServers };
