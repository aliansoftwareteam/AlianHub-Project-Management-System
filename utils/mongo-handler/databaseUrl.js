/* MONGODB_URL may carry options (`/?replicaSet=…&tls=true`); the database name belongs before them, or the
 * driver reads it as part of the last option. Atlas SRV records name the auth source themselves. */
const databaseUrl = (url, db = '') => {
    const raw = String(url || '').trim();
    const at = raw.indexOf('?');
    const hosts = (at < 0 ? raw : raw.slice(0, at)).replace(/\/+$/, '');
    const options = new URLSearchParams(at < 0 ? '' : raw.slice(at + 1));
    if (!hosts.startsWith('mongodb+srv') && !options.has('authSource')) options.set('authSource', 'admin');
    const query = options.toString();
    return `${hosts}/${db}${query ? `?${query}` : ''}`;
};

module.exports = { databaseUrl };
