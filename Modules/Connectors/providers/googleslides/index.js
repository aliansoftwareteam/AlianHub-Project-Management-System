const { googleWorkspaceMcp, SCOPE } = require('../googleWorkspaceMcp');

module.exports = googleWorkspaceMcp({
    id: 'googleslides',
    name: 'Google Slides',
    host: 'slidesmcp.googleapis.com',
    products: { presentations: [`${SCOPE}presentations`] },
});
