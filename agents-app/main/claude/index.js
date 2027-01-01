const { findClaude, isTooOld } = require('./find');
const { signInStatus, signOutClaude, openSignIn, planName } = require('./account');
const { createInstaller } = require('./install');

const READY_CACHE_MS = 30 * 1000;
const PHASE = Object.freeze({ CHECKING: 'checking', NOT_FOUND: 'notFound', TOO_OLD: 'tooOld', INSTALLING: 'installing', SIGNED_OUT: 'signedOut', SIGNING_IN: 'signingIn', NO_PLAN: 'noPlan', READY: 'ready' });

/* Claude Code on this PC: found or not, new enough or not, signed in or not, and whether its plan can do jobs. */
const createClaude = ({
  find = findClaude, status = signInStatus, signIn = openSignIn, signOut = signOutClaude, installer = createInstaller(),
  now = Date.now, onChange = () => {}, log = () => {},
} = {}) => {
  let bin = null;
  let checkedAt = 0;
  let state = { phase: PHASE.CHECKING, version: null, method: null, plan: null, paidBy: null, installFailed: false, signOutFailed: false };

  const set = (patch) => {
    state = { ...state, ...patch };
    try { onChange({ ...state }); } catch {}
    return { ...state };
  };

  const refresh = async () => {
    const found = await find();
    checkedAt = now();
    if (!found.found) {
      bin = null;
      return set({ phase: PHASE.NOT_FOUND, version: null, method: null, plan: null, paidBy: null });
    }
    bin = found.path;
    if (isTooOld(found.version)) return set({ phase: PHASE.TOO_OLD, version: found.version, method: null, plan: null, paidBy: null });
    const account = await status(bin);
    let phase = PHASE.SIGNED_OUT;
    if (account.signedIn) phase = account.planOk ? PHASE.READY : PHASE.NO_PLAN;
    return set({ phase, version: found.version, method: account.method, plan: account.signedIn ? planName(account.plan) : null, paidBy: account.paidBy || null, installFailed: false, signOutFailed: false });
  };

  const ready = async () => {
    if (!(state.phase === PHASE.READY && bin && now() - checkedAt < READY_CACHE_MS)) {
      try {
        await refresh();
      } catch (error) {
        log(`checking Claude failed: ${error.message}`);
      }
    }
    return { ok: state.phase === PHASE.READY && Boolean(bin), bin };
  };

  const install = async ({ agreed } = {}) => {
    if (agreed !== true || installer.busy()) return { ...state };
    set({ phase: PHASE.INSTALLING, installFailed: false });
    const result = await installer.install({ agreed: true });
    if (!result.ok) log(`installing Claude failed (${result.reason}${result.code !== undefined ? ` ${result.code}` : ''})`);
    const after = await refresh();
    return [PHASE.NOT_FOUND, PHASE.TOO_OLD].includes(after.phase) ? set({ installFailed: true }) : after;
  };

  const openSignIn = async (way) => {
    if (!bin) await refresh();
    if (!bin) return { ...state };
    set({ phase: PHASE.SIGNING_IN });
    await signIn(bin, { way });
    return refresh();
  };

  const signOutNow = async () => {
    if (!bin) await refresh();
    if (!bin) return { ...state };
    const out = await signOut(bin).catch(() => ({ ok: false }));
    if (!out.ok) log('signing Claude out failed');
    const after = await refresh();
    return out.ok ? after : set({ signOutFailed: true });
  };

  return { refresh, ready, install, openSignIn, signOut: signOutNow, state: () => ({ ...state }) };
};

module.exports = { PHASE, createClaude };
