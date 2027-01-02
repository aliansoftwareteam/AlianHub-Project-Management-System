const nodeFs = require('fs');
const path = require('path');

/*
 * How each talk ended, kept on this PC until AlianHub has it: a talk that stays open there keeps its agent from every
 * other talk. With no file it is kept in memory only. Never a pass.
 */
const createTalkEnds = ({ file = null, fs = nodeFs, log = () => {} } = {}) => {
  let ends = [];

  const save = () => {
    if (!file) return;
    try {
      if (!ends.length) {
        fs.rmSync(file, { force: true });
        return;
      }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temp = `${file}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(ends), 'utf8');
      fs.renameSync(temp, file);
    } catch (error) {
      log(`a talk's end could not be kept: ${error.message}`);
    }
  };

  const load = () => {
    if (!file) return;
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      ends = saved.filter((end) => end && end.runId && end.cid && end.body);
    } catch {
      ends = [];
    }
  };

  const all = () => ends.slice();

  const set = (end) => {
    ends = [...ends.filter((other) => other.runId !== end.runId), end];
    save();
  };

  const remove = (runId) => {
    ends = ends.filter((end) => end.runId !== runId);
    save();
  };

  const clear = () => {
    ends = [];
    save();
  };

  load();

  return { all, set, remove, clear };
};

module.exports = { createTalkEnds };
