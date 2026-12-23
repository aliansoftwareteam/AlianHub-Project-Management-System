/* Companies this install is deleting, or has deleted, since this process started. Kept after the drop:
 * a deleted company's id comes back only through a restore, which clears the set. */
const { acrossServers } = require('../../Config/cache/acrossServers');

const retiring = new Set();

exports.markRetiring = acrossServers('retiring:mark', (db) => retiring.add(String(db)));
exports.clearRetiring = acrossServers('retiring:clear', (db) => retiring.delete(String(db)));
exports.isRetiring = (db) => retiring.has(String(db));
exports.clearAllRetiring = acrossServers('retiring:clear-all', () => retiring.clear());

exports.retiringRefusal = () => ({ status: false, statusCode: 404, statusText: 'This company is being deleted.' });
