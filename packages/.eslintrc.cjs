module.exports = {
    ignorePatterns: ['!**/public/'],
    parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
    overrides: [
        { files: ['**/*.cjs'], parserOptions: { sourceType: 'script' } },
        { files: ['plugin-sdk/dist/*.js'], parserOptions: { sourceType: 'script' }, rules: { 'no-unused-vars': ['warn', { vars: 'local' }] } },
        {
            files: ['plugin-sdk/src/client.js', 'plugin-sdk/dist/*.js', 'plugin-sdk/cli/dev/host/*.js', 'create-alianhub-plugin/templates/**/public/*.js'],
            env: { browser: true, node: false },
        },
    ],
};
