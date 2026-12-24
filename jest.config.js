const clockShifted = Boolean(process.env.CLOCK_SHIFT_DAYS);
const clockSkip = clockShifted ? require('./tests/support/clock-skip') : { backend: [] };

const base = {
    testEnvironment: 'node',
    rootDir: __dirname,
    testPathIgnorePatterns: ['/node_modules/', '<rootDir>/frontend/', '<rootDir>/time-tracker-app/', '<rootDir>/.claude/']
};

module.exports = {
    projects: [
        {
            ...base,
            displayName: 'unit',
            testMatch: ['<rootDir>/tests/*.test.js'],
            setupFiles: ['<rootDir>/tests/support/shift-clock.js', '<rootDir>/tests/support/budget-cache.js'],
            testPathIgnorePatterns: [...base.testPathIgnorePatterns, ...clockSkip.backend]
        },
        { ...base, displayName: 'conventions', testMatch: ['<rootDir>/tests/conventions/*.test.js'] },
        {
            // Run through `npm run test:integration`: MongoDB driver 7 loads `os` with import(), which Jest
            // allows only under --experimental-vm-modules; without it the handshake goes out empty and is refused.
            ...base,
            displayName: 'integration',
            testMatch: ['<rootDir>/tests/integration/*.int.test.js'],
            globalSetup: '<rootDir>/tests/integration/globalSetup.js',
            globalTeardown: '<rootDir>/tests/integration/globalTeardown.js',
            setupFilesAfterEnv: ['<rootDir>/tests/integration/testTimeout.js']
        }
    ],
    maxWorkers: '50%',
    // A worker that grows past this is replaced between files; without it one long-lived worker ran out of heap in CI.
    workerIdleMemoryLimit: '1500MB',
    verbose: true
};
