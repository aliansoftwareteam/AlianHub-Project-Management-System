const NOTES = Object.freeze(['run.waiting', 'run.stop', 'computer.removed', 'agents.changed', 'teams.changed', 'run.talk', 'proposal.changed', 'proposal.change', 'master_rules', 'skills', 'policy']);
const SERVER_EVENT = 'agentsChanged';
const COMPANY_ROOM = 'selected_companies_';
const RETRY_MS = [2000, 5000, 15000, 30000, 60000];

/*
 * The server's socket for the person's own notes: namespace /userid_<company>_<person>, the access
 * token in the handshake's auth (never in the address), then the company room the server tells
 * the owner's notes to. `onNote(kind, payload)` gets run.waiting, run.stop, computer.removed, and
 * the older `computer` note, which only says that something about a PC changed.
 */
const createLiveNotes = ({ io, workspace, identity, token, refresh = async () => ({ ok: false }), onNote, log = () => {}, timers = { setTimeout, clearTimeout } }) => {
  let socket = null;
  let retry = null;
  let failures = 0;
  let wanted = false;

  const tell = (kind, payload) => {
    try { onNote(kind, payload || {}); } catch (error) { log(`a live note handler failed: ${error.message}`); }
  };

  const fromServerEvent = (payload) => {
    const kind = payload && payload.kind;
    if (NOTES.includes(kind) || kind === 'computer') tell(kind, payload);
  };

  const later = () => {
    if (!wanted || retry) return;
    const wait = RETRY_MS[Math.min(failures, RETRY_MS.length - 1)];
    failures += 1;
    retry = timers.setTimeout(() => {
      retry = null;
      if (wanted && socket && !socket.connected && !socket.active) socket.connect();
    }, wait);
  };

  const connect = () => {
    const { companyId, userId } = identity();
    if (!companyId || !userId || !/^\w+$/.test(companyId) || !/^\w+$/.test(userId)) return false;
    wanted = true;
    if (socket) return true;
    socket = io(`${workspace()}/userid_${companyId}_${userId}`, {
      auth: (cb) => cb({ token: token() || '' }),
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 60000,
    });
    socket.on('connect', () => {
      failures = 0;
      socket.emit('joinCompaniesRoom', { roomName: `${COMPANY_ROOM}${companyId}**${socket.id}`, socketId: socket.id });
      tell('connected', {});
    });
    /* A refusal by the server's check is not retried by socket.io itself; a fresh token is fetched first. */
    socket.on('connect_error', async (error) => {
      log(`live notes could not connect: ${error && error.message}`);
      if (/authentication/i.test(String(error && error.message))) await refresh().catch(() => null);
      later();
    });
    socket.on(SERVER_EVENT, fromServerEvent);
    NOTES.forEach((kind) => socket.on(kind, (payload) => tell(kind, payload)));
    return true;
  };

  const disconnect = () => {
    wanted = false;
    if (retry) timers.clearTimeout(retry);
    retry = null;
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
    }
    socket = null;
  };

  return { connect, disconnect, connected: () => Boolean(socket && socket.connected) };
};

module.exports = { NOTES, SERVER_EVENT, COMPANY_ROOM, createLiveNotes };
