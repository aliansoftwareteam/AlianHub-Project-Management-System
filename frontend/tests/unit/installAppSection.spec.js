import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import InstallAppSection from '@/views/Settings/MySettings/InstallAppSection.vue';
import { installState, watchInstallPrompt, resetInstallPrompt, installedNow } from '@/serviceWorker/installPrompt';

const UA = {
    chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    chromiumLinux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chromium/131.0.0.0 Chrome/131.0.0.0 Safari/537.36',
    safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    firefoxUbuntu: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    chromeIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
    firefoxAndroid: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
    chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};

const fakeWindow = ({ ua = UA.chrome, standalone = false, secure = true, touchPoints = 0 } = {}) => {
    const listeners = {};
    return {
        isSecureContext: secure,
        navigator: { userAgent: ua, maxTouchPoints: touchPoints },
        matchMedia: (query) => ({ matches: standalone && query === '(display-mode: standalone)' }),
        addEventListener: (type, handler) => { listeners[type] = handler; },
        fire: (type, event = {}) => listeners[type] && listeners[type](event),
    };
};

describe('installState', () => {
    it('offers the button whenever the browser hands over an install offer', () => {
        expect(installState(fakeWindow(), { available: true })).toBe('available');
    });

    it('says the app is in use when running in its own window, even with an offer', () => {
        expect(installState(fakeWindow({ standalone: true }), { available: true })).toBe('standalone');
    });

    it('reports an install made in this session ahead of anything else', () => {
        expect(installState(fakeWindow(), { installed: true })).toBe('installed');
    });

    it.each([
        ['chrome', UA.chrome, 'chromium'],
        ['edge', UA.edge, 'chromium'],
        ['chromium on ubuntu', UA.chromiumLinux, 'chromium'],
        ['safari on mac', UA.safariMac, 'safari'],
        ['firefox on ubuntu', UA.firefoxUbuntu, 'firefox'],
        ['safari on iphone', UA.safariIphone, 'ios'],
        ['chrome on iphone', UA.chromeIphone, 'ios'],
        ['firefox on android', UA.firefoxAndroid, 'firefoxAndroid'],
        ['chrome on android', UA.chromeAndroid, 'chromium'],
        ['unknown', 'curl/8.0', 'unsupported'],
    ])('without an offer, %s gets its own instructions', (_name, ua, expected) => {
        expect(installState(fakeWindow({ ua }))).toBe(expected);
    });

    it('treats an iPad, which reports itself as a Mac, as iOS', () => {
        expect(installState(fakeWindow({ ua: UA.safariMac, touchPoints: 5 }))).toBe('ios');
    });

    it('says the app is in use inside a home-screen app on iOS', () => {
        const win = fakeWindow({ ua: UA.safariIphone });
        win.navigator.standalone = true;
        expect(installState(win)).toBe('standalone');
    });

    it('explains HTTPS before browser instructions on an insecure page', () => {
        expect(installState(fakeWindow({ secure: false }))).toBe('insecure');
    });
});

describe('the Install app card in My settings', () => {
    beforeEach(() => resetInstallPrompt());
    afterEach(() => vi.unstubAllGlobals());

    const mountCard = () => mount(InstallAppSection, { global: { stubs: { ShellIcon: true } } });

    it('shows the button once the browser offers an install, and the click opens the browser dialog', async () => {
        const win = fakeWindow();
        const offer = { preventDefault: vi.fn(), prompt: vi.fn().mockResolvedValue(undefined) };
        watchInstallPrompt(win);
        win.fire('beforeinstallprompt', offer);

        const wrapper = mountCard();
        const button = wrapper.find('[data-test="install-app-button"]');
        expect(button.exists()).toBe(true);
        expect(button.text()).toContain('Settings.install_button');

        await button.trigger('click');
        await flushPromises();
        expect(offer.prompt).toHaveBeenCalledTimes(1);
        expect(wrapper.find('[data-test="install-app-button"]').exists()).toBe(false);
    });

    it('confirms the install once the browser reports it', async () => {
        const win = fakeWindow();
        watchInstallPrompt(win);
        win.fire('beforeinstallprompt', { preventDefault: vi.fn(), prompt: vi.fn() });
        win.fire('appinstalled');
        expect(installedNow.value).toBe(true);

        const state = mountCard().find('[data-test="install-app-state"]');
        expect(state.attributes('data-state')).toBe('installed');
        expect(state.text()).toBe('Settings.install_installed');
    });

    it('shows instructions instead of a button when there is no offer', () => {
        vi.stubGlobal('navigator', { userAgent: UA.firefoxUbuntu });
        const wrapper = mountCard();
        expect(wrapper.find('[data-test="install-app-button"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="install-app-state"]').text()).toBe('Settings.install_firefox');
    });

    it.each([
        ['an iPhone', { userAgent: UA.safariIphone }, 'Settings.install_ios'],
        ['Firefox on Android', { userAgent: UA.firefoxAndroid }, 'Settings.install_firefox_android'],
    ])('shows the phone instructions on %s', (_name, nav, key) => {
        vi.stubGlobal('navigator', nav);
        const wrapper = mountCard();
        expect(wrapper.find('[data-test="install-app-button"]').exists()).toBe(false);
        expect(wrapper.find('[data-test="install-app-state"]').text()).toBe(key);
    });
});
