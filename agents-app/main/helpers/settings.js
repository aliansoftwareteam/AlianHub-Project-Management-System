const nodeCrypto = require('crypto');
const nodeFs = require('fs');

const DEFAULTS = Object.freeze({ startWithWindows: true, workspace: null, installId: null, computerId: null });

const newInstallId = (randomBytes = nodeCrypto.randomBytes) => randomBytes(24).toString('base64url');

/* A small JSON file in userData. Written to a temporary file and renamed so a crash mid-write
 * never leaves half a file. Secrets never go here. */
const createSettings = ({ file, fs = nodeFs, randomBytes = nodeCrypto.randomBytes }) => {
  let values = { ...DEFAULTS };

  const load = () => {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      values = { ...DEFAULTS, ...(parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}) };
    } catch {
      values = { ...DEFAULTS };
    }
    return { ...values };
  };

  const save = () => {
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(values, null, 2), 'utf8');
    fs.renameSync(temp, file);
  };

  const get = (key) => values[key];

  const set = (patch) => {
    values = { ...values, ...patch };
    save();
    return { ...values };
  };

  const ensureInstallId = () => {
    if (!values.installId) set({ installId: newInstallId(randomBytes) });
    return values.installId;
  };

  /* A PC removed in AlianHub keeps refusing its old installId, so this computer starts over as a new one. */
  const resetInstallId = () => set({ installId: newInstallId(randomBytes), computerId: null }).installId;

  return { load, get, set, ensureInstallId, resetInstallId, all: () => ({ ...values }) };
};

module.exports = { DEFAULTS, newInstallId, createSettings };
