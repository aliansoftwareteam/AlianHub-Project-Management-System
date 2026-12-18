import { sniffMime } from './formats';

export function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    return btoa(binary);
}

export function base64ToBytes(text) {
    const clean = String(text || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!clean || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) throw new Error('bad_base64');
    const binary = atob(clean.padEnd(Math.ceil(clean.length / 4) * 4, '='));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

/* Takes a data URL or bare Base64 and trusts the bytes, not the declared type. */
export function parseImageText(text) {
    const value = String(text || '').trim();
    const match = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(value);
    if (match && !match[2]) throw new Error('not_base64');
    const bytes = base64ToBytes(match ? match[3] : value);
    const mime = sniffMime(bytes);
    if (!mime) throw new Error('not_image');
    return { mime, bytes, declared: match ? match[1] : '' };
}

export const toDataUrl = (mime, base64) => `data:${mime};base64,${base64}`;
