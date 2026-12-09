/* A provider's sign-in opens in a small window over the app. Some providers cut the window off from its opener
 * (Cross-Origin-Opener-Policy), so the way back is a same-origin BroadcastChannel and a mark in localStorage,
 * never window.opener. */
const POPUP_NAME = "ah-connector-signin";
const MARK = "ah.connector.popup";
const CHANNEL = "ah.connector.return";
const WIDTH = 520;
const HEIGHT = 680;
// A provider's sign-in state lives ten minutes, so an older mark is from a window that was closed halfway.
const MARK_TTL_MS = 10 * 60 * 1000;
// The opener takes an answer only while it is fresh, and the window waits well past that for the ack, so a slow
// opener leaves the sign-in to the window instead of both spending the same code.
const ANSWER_FRESH_MS = 1000;
const ACK_WAIT_MS = 3000;

let listening = null;

const markedProvider = () => {
    try {
        const mark = JSON.parse(window.localStorage.getItem(MARK) || "null");
        return mark && typeof mark.provider === "string" && Date.now() - Number(mark.at) < MARK_TTL_MS ? mark.provider : "";
    } catch (e) {
        return "";
    }
};

const features = () => {
    const left = Math.round(window.screenX + Math.max(0, (window.outerWidth - WIDTH) / 2));
    const top = Math.round(window.screenY + Math.max(0, (window.outerHeight - HEIGHT) / 2));
    return `popup=yes,width=${WIDTH},height=${HEIGHT},left=${left},top=${top}`;
};

const stopListening = () => {
    if (listening) listening.close();
    listening = null;
};

/* True when the sign-in opened in its own window; otherwise the whole page has gone to the provider. */
export const openConsent = (url, provider) => {
    if (!url) return false;
    stopListening();
    const popup = provider && typeof window.BroadcastChannel === "function" ? window.open(url, POPUP_NAME, features()) : null;
    if (!popup) {
        window.localStorage.removeItem(MARK);
        window.location.assign(url);
        return false;
    }
    window.localStorage.setItem(MARK, JSON.stringify({ provider, at: Date.now() }));
    listening = new window.BroadcastChannel(CHANNEL);
    listening.onmessage = (event) => {
        if (!event.data || event.data.connector !== provider || typeof event.data.hash !== "string") return;
        if (!(Date.now() - Number(event.data.sentAt) < ANSWER_FRESH_MS)) return;
        listening.postMessage({ ack: event.data.id });
        stopListening();
        window.focus();
        window.location.hash = event.data.hash;
    };
    if (typeof popup.focus === "function") popup.focus();
    return true;
};

const RETURN_KEYS = ["connector", "state", "code", "result", "reason"];

/* Run before the app mounts: in the sign-in window it hands the provider's answer to the tab that opened it and
 * closes. If the browser keeps the window open, it reloads without the answer so the code is not spent twice.
 * False when this is no sign-in window; otherwise a promise of whether the opener took the answer. When the opener
 * has gone, the answer stays in the address and this window mounts the app to finish the sign-in itself. */
export const answerConsentPopup = () => {
    const hash = window.location.hash || "";
    const at = hash.indexOf("?");
    if (at < 0) return false;
    const params = new URLSearchParams(hash.slice(at + 1));
    const provider = params.get("connector");
    if (!provider || markedProvider() !== provider || typeof window.BroadcastChannel !== "function") return false;
    window.localStorage.removeItem(MARK);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const channel = new window.BroadcastChannel(CHANNEL);
    return new Promise((resolve) => {
        const timer = window.setTimeout(() => {
            channel.close();
            resolve(false);
        }, ACK_WAIT_MS);
        channel.onmessage = (event) => {
            if (!event.data || event.data.ack !== id) return;
            window.clearTimeout(timer);
            channel.close();
            RETURN_KEYS.forEach((key) => params.delete(key));
            const left = params.toString();
            window.history.replaceState(null, "", `${hash.slice(0, at)}${left ? `?${left}` : ""}`);
            window.close();
            window.setTimeout(() => { if (!window.closed) window.location.reload(); }, 500);
            resolve(true);
        };
        channel.postMessage({ connector: provider, hash, id, sentAt: Date.now() });
    });
};
