/* Playwright can miss the first commit of a tab the page opens itself: it listens for navigations only once the
 * tab has answered Page.getFrameTree. The tab then never raises "page", or every locator in it waits for a
 * navigation that has already finished. Chromium's own list of tabs does not depend on that. */
async function watchNewTabs(browser) {
    const cdp = await browser.newBrowserCDPSession();
    const pages = async () => (await cdp.send('Target.getTargets')).targetInfos.filter(({ type }) => type === 'page');
    const before = new Set((await pages()).map(({ targetId }) => targetId));
    const opened = async () => (await pages()).filter(({ targetId }) => !before.has(targetId));

    return {
        urls: async () => (await opened()).map(({ url }) => url),
        close: async () => {
            for (const { targetId } of await opened()) await cdp.send('Target.closeTarget', { targetId });
            await cdp.detach();
        },
    };
}

module.exports = { watchNewTabs };
