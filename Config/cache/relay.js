const { randomUUID } = require('crypto');
const logger = require('../loggerConfig');
const redis = require('./redisDriver');
const { encode, decode } = require('./codec');
const { openClient, safeMessage } = require('./connection');

/* Messages between the servers of one install, over Redis publish and subscribe. A message is for the servers
 * running now: one sent while Redis is out of reach is not delivered later. With one server, or without Redis,
 * nothing is sent and every call here is a no-op. */
const SERVER_ID = randomUUID();
const ANSWER_WAIT_MS = 500;
const SUBSCRIBE_RETRY_MS = 2000;

const handlers = new Map();
const answers = new Map();
const waiting = new Map();
let publisher = null;
let subscriber = null;
let channel = '';

const isOn = () => Boolean(publisher) && publisher.status === 'ready';

const send = async (message) => {
    if (!isOn()) return 0;
    try {
        return await publisher.publish(channel, encode({ ...message, from: SERVER_ID }));
    } catch (error) {
        logger.warn(`[relay] ${message.topic || message.kind} was not sent to the other servers: ${safeMessage(error)}`);
        return 0;
    }
};

const publish = (topic, body) => send({ kind: 'tell', topic, body });

const on = (topic, handler) => {
    if (!handlers.has(topic)) handlers.set(topic, []);
    handlers.get(topic).push(handler);
};

/* What this server answers when another one asks `topic`. */
const answer = (topic, respond) => { answers.set(topic, respond); };

/* The answers of the other servers, as many as came within the wait. */
async function ask(topic, body) {
    if (!isOn()) return [];
    const id = randomUUID();
    const replies = [];
    let settle;
    const settled = new Promise((resolve) => { settle = resolve; });
    let expected = Infinity;
    const check = () => { if (replies.length >= expected) settle(); };
    waiting.set(id, (reply) => { replies.push(reply); check(); });
    const timer = setTimeout(settle, ANSWER_WAIT_MS);
    // Redis counts the servers it reached, this one among them.
    send({ kind: 'ask', topic, body, id }).then((reached) => { expected = Math.max(0, reached - 1); check(); });
    await settled;
    clearTimeout(timer);
    waiting.delete(id);
    return replies;
}

answer('alive', () => true);

const hasOtherServers = async () => (await ask('alive')).length > 0;

async function receive(text) {
    let message;
    try {
        message = decode(text);
    } catch (error) {
        logger.warn(`[relay] a message could not be read: ${error.message}`);
        return;
    }
    if (!message || message.from === SERVER_ID) return;
    if (message.kind === 'reply') {
        const take = message.to === SERVER_ID && waiting.get(message.id);
        if (take) take(message.body);
        return;
    }
    try {
        if (message.kind === 'ask') {
            const respond = answers.get(message.topic);
            const body = respond ? await respond(message.body) : null;
            await send({ kind: 'reply', to: message.from, id: message.id, body });
            return;
        }
        (handlers.get(message.topic) || []).forEach((handler) => handler(message.body));
    } catch (error) {
        logger.error(`[relay] ${message.topic} failed: ${error.message || error}`);
    }
}

/* A slow Redis can time this out on a connection that stays up, so 'ready' does not come again to retry it. */
async function listen(client) {
    try {
        await client.subscribe(channel);
    } catch (error) {
        logger.warn(`[relay] subscribe failed: ${safeMessage(error)}`);
        setTimeout(() => { if (client === subscriber && client.status === 'ready') listen(client); }, SUBSCRIBE_RETRY_MS).unref();
    }
}

async function connect(url) {
    if (publisher || !url || !redis.active()) return;
    channel = `${redis.baseName()}:relay`;
    publisher = openClient(url, 'relay');
    subscriber = openClient(url, 'relay-subscriber');
    subscriber.on('message', (_channel, text) => { receive(text); });
    subscriber.on('ready', () => { listen(subscriber); });
    await Promise.all([publisher, subscriber].map((client) => client.connect().catch(() => {})));
}

function disconnect() {
    [publisher, subscriber].forEach((client) => client && client.disconnect());
    publisher = null;
    subscriber = null;
}

module.exports = { SERVER_ID, connect, disconnect, isOn, publish, on, answer, ask, hasOtherServers };
