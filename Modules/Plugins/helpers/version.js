let cached;

function getAppVersion() {
    if (cached) return cached;
    try {
        const pkg = require('../../../package.json');
        cached = pkg.version || '0.0.0';
    } catch {
        cached = '0.0.0';
    }
    return cached;
}

module.exports = { getAppVersion };
