const nodeFs = require('fs');

/* The refresh token is kept on disk only encrypted by safeStorage (Windows DPAPI for the signed-in
 * user). Without encryption it is not written at all: the person signs in again after a restart.
 * The access token is never written anywhere. */
const createSecretStore = ({ safeStorage, file, fs = nodeFs }) => {
  let accessToken = null;
  let refreshToken = null;
  let userId = null;

  const canPersist = () => {
    try {
      return Boolean(safeStorage && safeStorage.isEncryptionAvailable());
    } catch {
      return false;
    }
  };

  const removeFile = () => {
    try {
      fs.unlinkSync(file);
    } catch (error) {
      if (!error || error.code !== 'ENOENT') throw error;
    }
  };

  const persist = () => {
    if (!refreshToken || !canPersist()) {
      removeFile();
      return false;
    }
    const sealed = safeStorage.encryptString(JSON.stringify({ refreshToken, userId }));
    fs.writeFileSync(file, sealed);
    return true;
  };

  const setSession = (session) => {
    accessToken = session.accessToken || null;
    refreshToken = session.refreshToken || null;
    userId = session.userId ? String(session.userId) : userId;
    return { persisted: persist() };
  };

  const setAccessToken = (token) => {
    accessToken = token || null;
  };

  const restore = () => {
    if (!canPersist()) return null;
    let sealed;
    try {
      sealed = fs.readFileSync(file);
    } catch {
      return null;
    }
    try {
      const parsed = JSON.parse(safeStorage.decryptString(sealed));
      if (!parsed || !parsed.refreshToken) return null;
      refreshToken = String(parsed.refreshToken);
      userId = parsed.userId ? String(parsed.userId) : null;
      return { userId };
    } catch {
      removeFile();
      return null;
    }
  };

  const clear = () => {
    accessToken = null;
    refreshToken = null;
    userId = null;
    removeFile();
  };

  return {
    canPersist,
    setSession,
    setAccessToken,
    restore,
    clear,
    accessToken: () => accessToken,
    refreshToken: () => refreshToken,
    userId: () => userId,
  };
};

module.exports = { createSecretStore };
