const { googleWorkspaceMcp, SCOPE } = require('../googleWorkspaceMcp');

module.exports = googleWorkspaceMcp({
    id: 'googledocs',
    name: 'Google Docs',
    host: 'docsmcp.googleapis.com',
    products: { documents: [`${SCOPE}documents`] },
});
