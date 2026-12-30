const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
    testDir: './specs',
    outputDir: './test-results',
    globalSetup: require.resolve('./support/global-setup.js'),
    fullyParallel: true,
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 1 : 0,
    workers: process.env.CI ? 2 : undefined,
    timeout: 60000,
    expect: { timeout: 15000 },
    reporter: [['list'], ['html', { outputFolder: 'report', open: 'never' }], ...(process.env.CI ? [[require.resolve('./support/summaryReporter.js')]] : [])],
    use: {
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        // Each test opens a fresh browser, which would install the app's worker and download the whole
        // bundle again. specs/app-shell.spec.js allows them for itself.
        serviceWorkers: 'block',
        consoleGuard: true,
        pageTreeOnFailure: true,
        // index.html loads Google Fonts and Google sign-in, and page.goto waits for both, so a slow outside
        // network could use up a test's time. The browser finds no host but this machine; a spec that needs an
        // outside page answers it with context.route, which runs before the lookup.
        launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'] },
    },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ],
});
