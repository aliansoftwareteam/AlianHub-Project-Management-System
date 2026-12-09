import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerConsentPopup, openConsent } from '@/views/Integrations/consentPopup';

const MARK = 'ah.connector.popup';
const RETURN = '/#/c1/ai/customize?connector=custom_a&state=s&code=c';
const posted = [];
const open = new Set();

/* Delivers to every other open channel, as BroadcastChannel does between tabs. */
class FakeChannel {
    constructor() { this.onmessage = null; open.add(this); }
    postMessage(data) {
        posted.push(data);
        [...open].filter((other) => other !== this).forEach((other) => queueMicrotask(() => other.onmessage && other.onmessage({ data })));
    }
    close() { open.delete(this); }
}

const markPopup = (at = Date.now()) => window.localStorage.setItem(MARK, JSON.stringify({ provider: 'custom_a', at }));

beforeEach(() => {
    posted.length = 0;
    open.clear();
    window.localStorage.clear();
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    window.BroadcastChannel = FakeChannel;
    vi.spyOn(window, 'close').mockImplementation(() => {});
    window.history.replaceState(null, '', RETURN);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('the sign-in window hand-back', () => {
    it('hands the answer to the opener and closes once the opener says it took it', async () => {
        vi.spyOn(window, 'open').mockReturnValue({ focus: vi.fn() });
        vi.spyOn(window, 'focus').mockImplementation(() => {});
        expect(openConsent('https://provider.example/authorize', 'custom_a')).toBe(true);
        await expect(answerConsentPopup()).resolves.toBe(true);
        expect(posted[0]).toEqual(expect.objectContaining({ connector: 'custom_a' }));
        expect(posted[1]).toEqual({ ack: posted[0].id });
        expect(window.localStorage.getItem(MARK)).toBeNull();
        expect(window.location.hash).not.toContain('code=');
        expect(window.close).toHaveBeenCalled();
    });

    it('keeps the answer and lets this window finish the sign-in when the opener has gone', async () => {
        vi.useFakeTimers();
        markPopup();
        const answered = answerConsentPopup();
        await vi.advanceTimersByTimeAsync(3000);
        await expect(answered).resolves.toBe(false);
        expect(window.location.hash).toContain('code=c');
        expect(window.close).not.toHaveBeenCalled();
    });

    it('leaves a late answer to the window, so the opener and the window never both spend the code', () => {
        vi.spyOn(window, 'open').mockReturnValue({ focus: vi.fn() });
        expect(openConsent('https://provider.example/authorize', 'custom_a')).toBe(true);
        const before = window.location.hash;
        const opener = [...open][0];
        opener.onmessage({ data: { connector: 'custom_a', hash: '#/c1/ai/customize?connector=custom_a&code=late', id: 'slow', sentAt: Date.now() - 1500 } });
        expect(posted).toEqual([]);
        expect(window.location.hash).toBe(before);
        expect(open.has(opener)).toBe(true);
    });

    it('treats a page as the app, not a sign-in window, when the mark is older than a sign-in can take', () => {
        markPopup(Date.now() - 11 * 60 * 1000);
        expect(answerConsentPopup()).toBe(false);
        expect(posted).toEqual([]);
    });

    it('treats a page as the app when this browser has no BroadcastChannel', () => {
        markPopup();
        vi.stubGlobal('BroadcastChannel', undefined);
        window.BroadcastChannel = undefined;
        expect(answerConsentPopup()).toBe(false);
    });
});

describe('opening the sign-in', () => {
    it('goes through the whole page when the browser blocks the window', () => {
        vi.spyOn(window, 'open').mockReturnValue(null);
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        expect(openConsent('https://provider.example/authorize', 'custom_a')).toBe(false);
        expect(assign).toHaveBeenCalledWith('https://provider.example/authorize');
    });

    it('goes through the whole page when this browser has no BroadcastChannel', () => {
        vi.stubGlobal('BroadcastChannel', undefined);
        window.BroadcastChannel = undefined;
        const popup = vi.spyOn(window, 'open');
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        expect(openConsent('https://provider.example/authorize', 'custom_a')).toBe(false);
        expect(popup).not.toHaveBeenCalled();
        expect(assign).toHaveBeenCalled();
    });

    it('forgets a half-finished window\'s mark when a sign-in goes through the whole page', () => {
        markPopup();
        const assign = vi.fn();
        vi.stubGlobal('location', { ...window.location, assign });
        expect(openConsent('https://provider.example/authorize')).toBe(false);
        expect(assign).toHaveBeenCalledWith('https://provider.example/authorize');
        expect(window.localStorage.getItem(MARK)).toBeNull();
    });
});
