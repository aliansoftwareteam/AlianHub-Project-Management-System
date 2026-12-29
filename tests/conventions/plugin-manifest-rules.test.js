const { KIT_DIR, outdated } = require('../../scripts/plugin-manifest-rules');

test('the developer kit carries the current manifest rules', () => {
    expect(outdated(KIT_DIR)).toEqual([]);
});
