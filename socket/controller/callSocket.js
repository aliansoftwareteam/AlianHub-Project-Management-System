const crypto = require('crypto');
const {
    joinRoom,
    leaveRoom,
    upsertRoom,
    removeRoom,
    findRoomsByPrefix,
} = require('../helper');
const { SCHEMA_TYPE } = require('../../Config/schemaType');
const { MongoDbCrudOpration } = require('../../utils/mongo-handler/mongoQueries');
const logger = require('../../Config/loggerConfig');
const { nonMembersOf } = require('../../Config/companyMembers');
const cache = require('../../Config/cache');
const relay = require('../../Config/cache/relay');

/**
 * Call signalling for main chat (AHE-3839).
 *
 * WebRTC needs two peers to exchange an offer, an answer and a trickle of ICE candidates
 * before media can flow. This carries those messages and nothing else — no audio or video
 * ever passes through the server. That is the whole point of the peer-to-peer approach:
 * a self-hoster's media never leaves the two browsers.
 *
 * ── Reaching a person, not a socket ────────────────────────────────────────────────
 * Every client joins `call_<companyId>_<userId>**<socketId>` on connect, so one person
 * with three tabs open has three entries under the same prefix. Ringing looks the prefix
 * up and rings all of them; the first to answer wins and the rest are told to stop. Any
 * other design leaves a call answered on the laptop still ringing on the phone.
 *
 * ── Identity ───────────────────────────────────────────────────────────────────────
 * The caller is ALWAYS `socket.user.uid` from the verified JWT, and the callee is ALWAYS
 * derived from the conversation's own participant list. Neither is ever read from the
 * payload. A caller-supplied callee id would let anyone ring anyone in the company, and a
 * caller-supplied caller id would let them do it wearing somebody else's name. This is
 * the same rule the HTTP side already follows (see Modules/MainChats — AHE-3834).
 *
 * ── State ──────────────────────────────────────────────────────────────────────────
 * A call lives in the shared cache for its lifetime, so the two people may be connected to different
 * servers of the install. Each server also keeps the calls its own devices are in: signals are relayed from
 * that copy, and it says which calls to keep alive and which one a dropped socket was in.
 */

const RING_TIMEOUT_MS = 45000;   // unanswered after this = missed
const RINGING_TTL_SECONDS = 60;
// An answered call is kept by the servers its devices are on; when they are all gone it expires.
const ACTIVE_TTL_SECONDS = 120;
const KEEP_ALIVE_MS = 30000;
const EMIT_TOPIC = 'call:emit';
const RING_TOPIC = 'call:ring';
const CHANGED_TOPIC = 'call:changed';
const MEDIA = new Set(['audio', 'video']);
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const REASON_MAX = 40;

/* A decline reason is shown on the caller's screen, so it travels as a few words and nothing else. */
const reasonText = (reason) => (typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, REASON_MAX) : 'declined');

const store = cache.durable('call');
const callKey = (callId) => `call:${callId}`;
const settledKey = (callId) => `settled:${callId}`;

// callId -> { callId, companyId, chatId, media, from, to, state, startedAt, answeredAt, callerSocketId, calleeSocketId }
const calls = new Map();
const ringTimers = new Map();
let keepAliveTimer = null;

const callRoomPrefix = (companyId, userId) => `call_${companyId}_${userId}`;
// A person can only be in one call at a time; claiming this keeps ring collisions honest.
const userKey = (companyId, userId) => `user:${companyId}:${userId}`;

/**
 * The company this socket is really allowed to act in.
 *
 * The namespace name is chosen by the client (`/userid_<companyId>_<userId>`), so it is a
 * request, not a fact. The JWT's audience is the fact — it lists the companies the token
 * was actually issued for. Cross-checking the two is what stops a logged-in user from
 * connecting to another tenant's namespace and ringing its members.
 */
const resolveCompanyId = (socket) => {
    const match = /^\/userid_([^_]+)_/.exec(socket.nsp && socket.nsp.name ? socket.nsp.name : '');
    if (!match) return '';
    const claimed = match[1];
    const aud = socket.user && socket.user.aud;
    const allowed = Array.isArray(aud) ? aud.map(String) : String(aud || '').split(',');
    return allowed.some((c) => c.trim() === claimed) ? claimed : '';
};

const emitHere = ({ companyId, userId, event, payload, exceptSocketId }) => {
    const rooms = findRoomsByPrefix(callRoomPrefix(companyId, userId)).filter((entry) => !exceptSocketId || entry.socketId !== exceptSocketId);
    rooms.forEach((entry) => {
        entry.namespace.to(entry.roomName).emit(event, payload);
    });
    return rooms.length;
};

const emitToUser = (companyId, userId, event, payload, { exceptSocketId } = {}) => {
    const message = { companyId, userId, event, payload, exceptSocketId };
    emitHere(message);
    relay.publish(EMIT_TOPIC, message);
};

const emitToSocketOwner = (socket, event, payload) => socket.emit(event, payload);

const stopRinging = (callId) => {
    clearTimeout(ringTimers.get(callId));
    ringTimers.delete(callId);
};

const keepAlive = async () => {
    for (const call of [...calls.values()].filter(({ state }) => state === 'active')) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.all([
            store.extend(callKey(call.callId), JSON.stringify(call), ACTIVE_TTL_SECONDS),
            store.extend(userKey(call.companyId, call.from), call.callId, ACTIVE_TTL_SECONDS),
            store.extend(userKey(call.companyId, call.to), call.callId, ACTIVE_TTL_SECONDS),
        ]).catch((error) => logger.warn(`call ${call.callId} could not be kept alive: ${error.message}`));
    }
};

const remember = (call) => {
    calls.set(call.callId, call);
    if (keepAliveTimer) return;
    keepAliveTimer = setInterval(keepAlive, KEEP_ALIVE_MS);
    keepAliveTimer.unref();
};

const forget = (callId) => {
    stopRinging(callId);
    calls.delete(callId);
    if (calls.size) return;
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
};

/* With Redis out of reach the copy here still lets a call that is under way carry on and be hung up. */
const orLocal = async (read, local) => {
    try {
        return await read();
    } catch (error) {
        if (!cache.isUnavailable(error)) throw error;
        return local();
    }
};

// Kept as text, which is what a renewal compares.
const write = (call, ttlSeconds) => store.set(callKey(call.callId), JSON.stringify(call), ttlSeconds);
const parsed = (text) => (text ? JSON.parse(text) : null);

const readCall = (callId) => orLocal(async () => parsed(await store.get(callKey(callId))), () => calls.get(callId));

/* A ringing call is settled once, by the first answer, refusal, cancel or timeout on any server. */
const settle = (callId, how) => orLocal(() => store.claim(settledKey(callId), how, RINGING_TTL_SECONDS), () => false);

const freeUsers = (call) => Promise.all([call.from, call.to].map((userId) => store.release(userKey(call.companyId, userId), call.callId)
    .catch((error) => logger.warn(`call ${call.callId}: ${userId} is free again only when the mark expires: ${error.message}`))));

/* Hands the call to the one that ends it and to nobody after that, so its line of history is written once. */
const takeCall = async (callId) => {
    const call = await orLocal(async () => parsed(await store.take(callKey(callId))), () => calls.get(callId));
    forget(callId);
    relay.publish(CHANGED_TOPIC, { callId, call: null });
    if (call) await freeUsers(call);
    return call;
};

/**
 * Resolve the conversation and the person on the other end of it.
 *
 * The lookup itself is the authorisation: the filter demands that the CALLER is one of the
 * conversation's assignees, so a chat they are not part of simply does not come back. The
 * callee is then whichever assignee is not the caller — never a value from the payload.
 */
const resolvePeer = async (companyId, callerUid, chatId) => {
    const chat = await MongoDbCrudOpration(companyId, {
        type: SCHEMA_TYPE.TASKS,
        data: [{
            _id: chatId,
            mainChat: true,
            AssigneeUserId: callerUid,
            deletedStatusKey: 0,
        }, { _id: 1, AssigneeUserId: 1, ProjectID: 1, sprintId: 1 }],
    }, 'findOne').catch((e) => {
        logger.error(`callSocket chat lookup failed: ${e && e.message ? e.message : e}`);
        return null;
    });
    if (!chat) return null;
    const parties = (Array.isArray(chat.AssigneeUserId) ? chat.AssigneeUserId : [])
        .map(String).filter(Boolean);
    const peer = parties.find((p) => p !== String(callerUid));
    // A conversation with only one distinct party is a note to self, not a call.
    if (!peer) return null;
    // A socket and a conversation both outlive a seat: neither end of a call is someone who has left the company.
    if ((await nonMembersOf(companyId, [String(callerUid), peer])).length) return null;
    return { peer, projectId: String(chat.ProjectID || ''), sprintId: String(chat.sprintId || '') };
};

/**
 * Leave a line in the conversation so the call shows up where people look for history.
 *
 * Written by the server, once, when the call ends — not by whichever client hung up. The
 * client that ends a call is often the one whose tab just closed, and two clients writing
 * it would put the same line in the chat twice.
 *
 * Sent as an ordinary text message on purpose: the chat already renders those, so call
 * history appears with no client change. A dedicated `call` message type would look
 * better and is the natural follow-up.
 */
const postCallMessage = async (call, text) => {
    if (!call.projectId || !call.chatId || !require('../../Modules/Entitlements/lifecycleGuard').writable()) return;
    await MongoDbCrudOpration(call.companyId, {
        type: SCHEMA_TYPE.COMMENTS,
        data: {
            message: text,
            userId: call.from,
            type: 'text',
            projectId: call.projectId,
            project: false,
            taskId: call.chatId,
            sprintId: call.sprintId,
            mediaURL: '', mediaName: '', mediaSize: 0,
            isDeleted: false, hasReply: false, mentionIds: [],
            replyMessageId: '', reply_id: '', reply_message: '', reply_type: '',
            reply_mediaName: '', reply_mediaURL: '', reply_mediaSize: 0,
            reply_mediaOriginalName: '', reply_createdAt: 0, reply_userId: '',
            createdAt: new Date(), updatedAt: new Date(),
        },
    }, 'save').catch((e) => {
        // History is a nicety; never let it take the call down with it.
        logger.error(`callSocket history write failed: ${e && e.message ? e.message : e}`);
    });
};

const durationText = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m ? `${m}m ${s}s` : `${s}s`;
};

const endCall = async (callId, reason, endedByUid) => {
    const call = await takeCall(callId);
    if (!call) return;
    const durationSec = call.answeredAt ? Math.round((Date.now() - call.answeredAt) / 1000) : 0;
    const payload = { callId, reason, durationSec, endedBy: endedByUid || null };
    emitToUser(call.companyId, call.from, 'call:ended', payload);
    emitToUser(call.companyId, call.to, 'call:ended', payload);
    const label = call.media === 'video' ? 'Video call' : 'Call';
    await postCallMessage(call, `${label} · ${durationText(durationSec)}`);
};

const ringOut = async ({ callId, companyId, chatId, from, to }) => {
    ringTimers.delete(callId);
    if (!(await settle(callId, 'timeout'))) return;
    const call = await takeCall(callId);
    if (!call) return;
    emitToUser(companyId, to, 'call:cancelled', { callId, reason: 'timeout' });
    emitToUser(companyId, from, 'call:missed', { callId, chatId });
    await postCallMessage(call, 'Missed call');
};

/* Every server that rings a device waits for the answer, so a call still rings out when the caller's server stops. */
const ringHere = (call) => {
    const { callId, companyId, chatId, media, from, to } = call;
    const devices = emitHere({ companyId, userId: to, event: 'call:incoming', payload: { callId, chatId, media, from } });
    if (devices && !ringTimers.has(callId)) {
        ringTimers.set(callId, setTimeout(() => {
            ringOut(call).catch((error) => logger.error(`call ${callId} could not ring out: ${error.message}`));
        }, RING_TIMEOUT_MS));
    }
    return devices;
};

const ringEverywhere = async (call) => {
    const here = ringHere(call);
    const elsewhere = await relay.ask(RING_TOPIC, call);
    return elsewhere.reduce((sum, devices) => sum + (Number(devices) || 0), here);
};

relay.on(EMIT_TOPIC, emitHere);
relay.answer(RING_TOPIC, ringHere);
relay.on(CHANGED_TOPIC, ({ callId, call }) => {
    if (!call) forget(callId);
    else {
        stopRinging(callId);
        if (calls.has(callId)) calls.set(callId, call);
    }
});

/** The party on the other side of a call from `uid`, or '' if uid is not in it. */
const otherParty = (call, uid) => {
    if (String(call.from) === String(uid)) return call.to;
    if (String(call.to) === String(uid)) return call.from;
    return '';
};

exports.callSocketHandler = ({ socket, namespace }) => {
    const uid = String((socket.user && socket.user.uid) || '');
    const companyId = resolveCompanyId(socket);

    // No verified identity or a namespace this token has no claim to: register nothing.
    // The handler stays inert rather than half-wired.
    if (!uid || !companyId) return;

    const myPrefix = callRoomPrefix(companyId, uid);
    const roomName = `${myPrefix}**${socket.id}`;
    joinRoom(socket, roomName);
    upsertRoom({ roomName, socketId: socket.id, namespace, socket });

    /** Start a call: authorise, register, ring every device the callee has open. */
    socket.on('call:invite', async ({ chatId, media } = {}) => {
        try {
            const kind = MEDIA.has(media) ? media : 'audio';
            if (typeof chatId !== 'string' || !OBJECT_ID.test(chatId)) return emitToSocketOwner(socket, 'call:error', { code: 'BAD_REQUEST', message: 'chatId is required.' });

            const callId = crypto.randomUUID();
            if (!(await store.claim(userKey(companyId, uid), callId, RINGING_TTL_SECONDS))) {
                return emitToSocketOwner(socket, 'call:error', { code: 'BUSY_SELF', message: 'You are already on a call.' });
            }
            const refuse = async (code, message) => {
                await store.release(userKey(companyId, uid), callId);
                return emitToSocketOwner(socket, 'call:error', { code, message });
            };

            const resolved = await resolvePeer(companyId, uid, chatId);
            // Same answer whether the chat does not exist or the caller is not in it —
            // telling them apart would confirm which conversations exist.
            if (!resolved) return await refuse('NOT_ALLOWED', 'Conversation not available.');
            const { peer, projectId, sprintId } = resolved;

            if (!(await store.claim(userKey(companyId, peer), callId, RINGING_TTL_SECONDS))) {
                return await refuse('BUSY_PEER', 'They are already on a call.');
            }

            const call = {
                callId,
                companyId,
                chatId: String(chatId),
                projectId,
                sprintId,
                media: kind,
                from: uid,
                to: peer,
                state: 'ringing',
                startedAt: Date.now(),
                answeredAt: null,
                callerSocketId: socket.id,
                calleeSocketId: null,
            };
            await write(call, RINGING_TTL_SECONDS);
            remember(call);

            const reached = await ringEverywhere(call);
            if (!reached) {
                // Nobody home. Fail immediately rather than ringing out for 45 seconds.
                emitToSocketOwner(socket, 'call:unavailable', { callId, reason: 'offline' });
                await takeCall(callId);
                return;
            }

            // `to` so the caller can show who they are ringing. They cannot be told this
            // from their own side: the client only knows the conversation, and the peer is
            // resolved here.
            emitToSocketOwner(socket, 'call:ringing', { callId, devices: reached, to: peer });
        } catch (error) {
            logger.error(`call:invite failed: ${error && error.message ? error.message : error}`);
            emitToSocketOwner(socket, 'call:error', { code: 'SERVER_ERROR', message: 'Could not start the call.' });
        }
    });

    const guarded = (event, handler) => socket.on(event, async (payload = {}) => {
        try {
            const { callId } = payload || {};
            if (typeof callId === 'string' && callId) await handler(payload);
        } catch (error) {
            logger.error(`${event} failed: ${error && error.message ? error.message : error}`);
        }
    });

    /** Answer. First device to get here wins; the rest are told to stop ringing. */
    guarded('call:accept', async ({ callId }) => {
        const ringing = await readCall(callId);
        if (!ringing || String(ringing.to) !== uid || ringing.state !== 'ringing') return;
        if (!(await settle(callId, 'accept'))) return;   // already answered, cancelled or timed out

        // Taken before it is written back: a call hung up meanwhile stays ended.
        if (!(await store.take(callKey(callId)))) return;
        const call = { ...ringing, state: 'active', answeredAt: Date.now(), calleeSocketId: socket.id };
        await write(call, ACTIVE_TTL_SECONDS);
        stopRinging(callId);
        remember(call);
        relay.publish(CHANGED_TOPIC, { callId, call });
        await keepAlive();

        // Silence this person's other devices before anything else.
        emitToUser(companyId, uid, 'call:takenElsewhere', { callId }, { exceptSocketId: socket.id });
        emitToUser(companyId, call.from, 'call:accepted', { callId, by: uid });
        emitToSocketOwner(socket, 'call:accepted', { callId, by: uid });
    });

    guarded('call:reject', async ({ callId, reason }) => {
        const call = await readCall(callId);
        if (!call || String(call.to) !== uid || call.state !== 'ringing' || !(await settle(callId, 'reject'))) return;
        emitToUser(companyId, uid, 'call:takenElsewhere', { callId }, { exceptSocketId: socket.id });
        emitToUser(companyId, call.from, 'call:rejected', { callId, reason: reasonText(reason) });
        await takeCall(callId);
    });

    const giveUp = async (call, reason) => {
        if (!(await settle(call.callId, 'cancel'))) return;
        emitToUser(companyId, call.to, 'call:cancelled', { callId: call.callId, reason });
        await takeCall(call.callId);
    };

    /** Caller gives up before it was answered. */
    guarded('call:cancel', async ({ callId }) => {
        const call = await readCall(callId);
        if (!call || String(call.from) !== uid || call.state !== 'ringing') return;
        await giveUp(call, 'cancelled');
    });

    /** Either party hangs up a connected call. */
    guarded('call:end', async ({ callId }) => {
        const call = await readCall(callId);
        if (!call || !otherParty(call, uid)) return;
        await endCall(callId, 'hangup', uid);
    });

    /**
     * Relay one signalling message to the other party.
     *
     * The sender must be in this call, and the destination is derived from the call rather
     * than from the message — otherwise this becomes an open relay for pushing arbitrary
     * payloads at any user in the company.
     */
    guarded('call:signal', async ({ callId, kind, payload }) => {
        const call = calls.get(callId) || await readCall(callId);
        if (!call) return;
        const peer = otherParty(call, uid);
        if (!peer) return;
        // 'state' carries mic/camera on-off. It has to travel out-of-band because a
        // disabled track keeps sending — black frames and silence — so the far side
        // cannot tell "camera off" from "dark room" by looking at the media alone.
        if (!['offer', 'answer', 'ice', 'state'].includes(kind)) return;
        emitToUser(companyId, peer, 'call:signal', { callId, kind, payload, from: uid });
    });

    /**
     * A dropped socket ends the call it was in — but only if this was the device actually
     * on the call. Closing a second tab must not hang up a call running in the first.
     */
    socket.on('disconnect', async () => {
        removeRoom(roomName);
        leaveRoom(socket, roomName);

        const here = [...calls.values()].filter((call) => [call.callerSocketId, call.calleeSocketId].includes(socket.id));
        for (const { callId } of here) {
            try {
                // eslint-disable-next-line no-await-in-loop
                const call = await readCall(callId);
                // Only the caller holds a call that still rings: a callee's tab closing is not an answer.
                // eslint-disable-next-line no-await-in-loop
                if (call) await (call.state === 'ringing' ? giveUp(call, 'caller_disconnected') : endCall(callId, 'disconnected', uid));
                else forget(callId);
            } catch (error) {
                logger.error(`call ${callId} could not be ended for a dropped socket: ${error.message}`);
            }
        }
    });
};

const reset = () => { [...new Set([...calls.keys(), ...ringTimers.keys()])].forEach(forget); };

// Exposed for tests and diagnostics — never mutate these from outside.
exports.__internals = { calls, keepAlive, reset, resolveCompanyId, callRoomPrefix };
