const { googleWorkspaceMcp, SCOPE } = require('../googleWorkspaceMcp');

module.exports = googleWorkspaceMcp({
    id: 'gmail',
    name: 'Gmail',
    host: 'gmailmcp.googleapis.com',
    products: { mail: [`${SCOPE}gmail.readonly`, `${SCOPE}gmail.compose`] },
});
