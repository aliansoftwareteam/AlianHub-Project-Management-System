const withDatabase = (url, db = '', { adminAuth = false } = {}) => {
    const [address, ...query] = String(url).split('?');
    const params = query.join('?').split('&').filter(Boolean);
    // mongodb+srv takes its authSource from the DNS TXT record.
    if (adminAuth && !address.startsWith('mongodb+srv') && !params.some((param) => /^authSource=/i.test(param))) {
        params.unshift('authSource=admin');
    }
    const search = params.length ? `?${params.join('&')}` : '';
    return `${address.replace(/\/+$/, '')}/${db}${search}`;
};

module.exports = { withDatabase };
