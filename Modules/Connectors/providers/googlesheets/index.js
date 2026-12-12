const { googleWorkspaceMcp, SCOPE } = require('../googleWorkspaceMcp');

module.exports = googleWorkspaceMcp({
    id: 'googlesheets',
    name: 'Google Sheets',
    host: 'sheetsmcp.googleapis.com',
    products: { spreadsheets: [`${SCOPE}spreadsheets`] },
});
