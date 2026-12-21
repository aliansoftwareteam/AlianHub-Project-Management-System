const HEARTBEAT_INTERVAL_MS = 30 * 1000;

/* One beat at a time: a slow server never gets a second beat stacked on the first. */
const createHeartbeat = ({ beat, intervalMs = HEARTBEAT_INTERVAL_MS, timers = { setInterval, clearInterval } }) => {
  let handle = null;
  let inFlight = false;

  const tick = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      await beat();
    } catch {
    } finally {
      inFlight = false;
    }
  };

  const start = () => {
    if (handle) return;
    handle = timers.setInterval(tick, intervalMs);
    tick();
  };

  const stop = () => {
    if (!handle) return;
    timers.clearInterval(handle);
    handle = null;
  };

  return { start, stop, running: () => Boolean(handle) };
};

module.exports = { HEARTBEAT_INTERVAL_MS, createHeartbeat };
