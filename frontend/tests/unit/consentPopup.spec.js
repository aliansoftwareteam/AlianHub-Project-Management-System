import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerConsentPopup, openConsent } from '@/views/Integrations/consentPopup';

const MARK = 'ah.connector.popup';
const posted = [];

class FakeChannel {
    postMessage(message) { posted.push(message); }
    close() {}
}

beforeEach(() => {
    posted.length = 0;
    window.localStorage.clear();
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    window.BroadcastChannel = FakeChannel;
    vi.spyOn(window, 'close').mockImplementation(() => {});
    window.history.replaceState(null, '', '/#/c1/ai/customize?connector=custom_a&state=s&code=c');
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('the sign-in window hand-back', () => {
    it('hands the answer to the opener when this window is the one it marked', () => {
        window.localStorage.setItem(MARK, JSON.stringify({ provider: 'custom_a', at: Date.now() }));
        expect(answerConsentPopup()).toBe(true);
        expect(posted).toEqual([expect.objectContaining({ connector: 'custom_a' })]);
        expect(window.localStorage.getItem(MARK)).toBeNull();
    });

    it('treats a page as the app, not a sign-in window, when the mark is older than a sign-in can take', () => {
        window.localStorage.setItem(MARK, JSON.stringify({ provider: 'custom_a', at: Date.now() - 11 * 60 * 1000 }));
        expect(answerConsentPopup()).toBe(false);
        expect(posted).toEqual([]);
    });

    it('forgets a half-finished window\'s mark when a sign-in goes through the whole page', () => {
        window.localStorage.setItem(MARK, JSON.stringify({ provider: 'custom_a', at: Date.now() }));
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        expect(openConsent('https://provider.example/authorize')).toBe(false);
        expect(assign).toHaveBeenCalledWith('https://provider.example/authorize');
        expect(window.localStorage.getItem(MARK)).toBeNull();
    });
});
