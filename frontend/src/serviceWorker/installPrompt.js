import { ref } from 'vue';

export const installAvailable = ref(false);
export const installedNow = ref(false);

let offer = null;

export const isStandalone = (win) => Boolean((win.matchMedia && win.matchMedia('(display-mode: standalone)').matches) || (win.navigator && win.navigator.standalone));

// iPadOS Safari reports itself as a Mac; only the touch points give it away.
const isIOS = (nav, ua) => /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);

/* Only Chromium browsers hand the page an install offer. Safari (File → Add to Dock), every iOS browser
 * (Share → Add to Home Screen) and Firefox cannot be driven from the page, so they get instructions instead
 * of a button. iOS is checked first because Chrome and Firefox there are WebKit and install the same way. */
export const installState = (win, { available = false, installed = false } = {}) => {
    if (isStandalone(win)) return 'standalone';
    if (installed) return 'installed';
    if (available) return 'available';
    if (win.isSecureContext === false) return 'insecure';
    const nav = win.navigator || {};
    const ua = nav.userAgent || '';
    if (isIOS(nav, ua)) return 'ios';
    if (/Android/.test(ua) && /Firefox\//.test(ua)) return 'firefoxAndroid';
    if (/Firefox\//.test(ua)) return 'firefox';
    if (/Chrome\/|Chromium\/|Edg\//.test(ua)) return 'chromium';
    if (/Safari\//.test(ua)) return 'safari';
    return 'unsupported';
};

/* Call before the app mounts: the browser fires beforeinstallprompt once, early. Holding the event
 * back also stops the browser's own install bar, so the only offer is the entry in the profile menu. */
export const watchInstallPrompt = (win = window) => {
    win.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        offer = event;
        installAvailable.value = !isStandalone(win);
    });
    win.addEventListener('appinstalled', () => {
        offer = null;
        installAvailable.value = false;
        installedNow.value = true;
    });
};

// A browser lets an offer be used once.
export const promptInstall = async () => {
    const event = offer;
    offer = null;
    installAvailable.value = false;
    if (event) await event.prompt();
};

export const resetInstallPrompt = () => {
    offer = null;
    installAvailable.value = false;
    installedNow.value = false;
};
