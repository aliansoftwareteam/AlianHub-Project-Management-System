import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function playwright() {
    try {
        return require('@playwright/test');
    } catch {
        return null;
    }
}

export const SKIP = playwright() ? false : 'Playwright is not installed';

/** A page in Chromium. `CHROMIUM_PATH` names another build than the one Playwright asks for. `problems` is what its console complained about. */
export async function openBrowser(t, options = {}) {
    const browser = await playwright().chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    t.after(() => browser.close());
    const page = await (await browser.newContext(options)).newPage();
    page.setDefaultTimeout(10000);
    const problems = [];
    page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
    page.on('pageerror', (error) => problems.push(error.message));
    return { page, problems };
}
