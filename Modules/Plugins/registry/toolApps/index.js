/* One file per first-party tool app, so the apps are built and changed without touching each other. */
module.exports = ['image', 'developer', 'text', 'data'].map((key) => require(`./${key}`));
