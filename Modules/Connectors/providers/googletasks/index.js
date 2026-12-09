const { googleWorkspaceMcp, SCOPE } = require('../googleWorkspaceMcp');

module.exports = googleWorkspaceMcp({
    id: 'googletasks',
    name: 'Google Tasks',
    host: 'tasksmcp.googleapis.com',
    products: { tasks: [`${SCOPE}tasks`] },
});
