const FOLD = { ß: 'ss', æ: 'ae', Æ: 'AE', ø: 'o', Ø: 'O', œ: 'oe', Œ: 'OE', đ: 'd', Đ: 'D', ł: 'l', Ł: 'L', þ: 'th', Þ: 'TH', ð: 'd', Ð: 'D', '&': ' and ' };

export function slugify(text, { separator = '-', lowercase = true, maxLength = 0, keepUnicode = false } = {}) {
    let out = String(text || '').replace(/[ßæÆøØœŒđĐłŁþÞðÐ&]/g, (ch) => FOLD[ch]);
    out = out.normalize('NFKD').replace(/\p{M}+/gu, '');
    const disallowed = keepUnicode ? /[^\p{L}\p{N}]+/gu : /[^A-Za-z0-9]+/g;
    out = out.replace(/['’]/g, '').replace(disallowed, ' ').trim().split(/\s+/).filter(Boolean).join(separator);
    if (lowercase) out = out.toLowerCase();
    if (maxLength > 0 && out.length > maxLength) {
        out = out.slice(0, maxLength);
        const cut = separator ? out.lastIndexOf(separator) : -1;
        if (cut > maxLength / 2) out = out.slice(0, cut);
    }
    return out;
}
