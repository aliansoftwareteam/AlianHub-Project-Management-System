const events = require('events');
const relay = require('../Config/cache/relay');
const { keepStreamOpen } = require('../Modules/Agents/engine/timeouts');

/* Progress of a long request, sent to the browser that opened a stream under the same id. The browser may be
 * connected to another server than the one doing the work. */
const progressStream = (topic) => {
    const eventEmitter = new events.EventEmitter();
    relay.on(topic, ({ evId, data }) => { eventEmitter.emit(evId, data); });

    const emitListener = (evId, data) => {
        if (!eventEmitter.emit(evId, data) && evId) relay.publish(topic, { evId, data });
    };

    const handleEvents = (req, res) => {
        try {
            keepStreamOpen(req);
            const evId = req.params.id;
            const sendProgress = (data) => {
                res.write(`data: ${JSON.stringify({ data })}\n\n`);
            };
            const onProgress = (data) => {
                if (data.step !== 'STOP') {
                    sendProgress(data);
                    return;
                }
                sendProgress({ ...data, step: 100 });
                eventEmitter.off(evId, onProgress);
                res.end();
            };
            eventEmitter.on(evId, onProgress);
        } catch (error) {
            console.error('ERROR IN EMITTER: ', error);
        }
    };

    return { emitListener, handleEvents };
};

module.exports = { progressStream };
