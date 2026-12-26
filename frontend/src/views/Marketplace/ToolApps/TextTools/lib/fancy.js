/* Unicode Mathematical Alphanumeric Symbols: [upper A, lower a, digit 0] code points, with letters Unicode placed elsewhere. */
const MATH = {
    bold: [0x1d400, 0x1d41a, 0x1d7ce],
    italic: [0x1d434, 0x1d44e, null, { h: 0x210e }],
    bold_italic: [0x1d468, 0x1d482],
    script: [0x1d49c, 0x1d4b6, null, { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 }],
    bold_script: [0x1d4d0, 0x1d4ea],
    fraktur: [0x1d504, 0x1d51e, null, { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 }],
    bold_fraktur: [0x1d56c, 0x1d586],
    double_struck: [0x1d538, 0x1d552, 0x1d7d8, { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 }],
    sans: [0x1d5a0, 0x1d5ba, 0x1d7e2],
    sans_bold: [0x1d5d4, 0x1d5ee, 0x1d7ec],
    sans_italic: [0x1d608, 0x1d622],
    monospace: [0x1d670, 0x1d68a, 0x1d7f6],
};

const SMALL_CAPS = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ';
const FLIP_FROM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?\'"()[]{}<>_&;';
const FLIP_TO = 'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz∀ꓭƆꓷƎℲ⅁HIſꓘ˥WNOԀῸꓤS⊥∩ΛMX⅄Z0ƖᄅƐㄣϛ9ㄥ86˙\'¡¿,„)(][}{><‾⅋؛';

export const FANCY_STYLES = [...Object.keys(MATH), 'circled', 'fullwidth', 'small_caps', 'strike', 'underline', 'upside_down'];

const isUpper = (ch) => ch >= 'A' && ch <= 'Z';
const isLower = (ch) => ch >= 'a' && ch <= 'z';
const isDigit = (ch) => ch >= '0' && ch <= '9';

function mathChar(ch, [upper, lower, digit, exceptions = {}]) {
    if (exceptions[ch]) return String.fromCodePoint(exceptions[ch]);
    if (isUpper(ch)) return String.fromCodePoint(upper + ch.charCodeAt(0) - 65);
    if (isLower(ch)) return String.fromCodePoint(lower + ch.charCodeAt(0) - 97);
    if (isDigit(ch) && digit) return String.fromCodePoint(digit + ch.charCodeAt(0) - 48);
    return ch;
}

function circled(ch) {
    if (isUpper(ch)) return String.fromCodePoint(0x24b6 + ch.charCodeAt(0) - 65);
    if (isLower(ch)) return String.fromCodePoint(0x24d0 + ch.charCodeAt(0) - 97);
    if (ch === '0') return '⓪';
    if (isDigit(ch)) return String.fromCodePoint(0x2460 + ch.charCodeAt(0) - 49);
    return ch;
}

function fullwidth(ch) {
    const code = ch.charCodeAt(0);
    if (ch === ' ') return '　';
    return code >= 0x21 && code <= 0x7e ? String.fromCharCode(code + 0xfee0) : ch;
}

const smallCap = (ch) => (isLower(ch) ? SMALL_CAPS[ch.charCodeAt(0) - 97] : ch);

const flipMap = new Map([...FLIP_FROM].map((ch, i) => [ch, [...FLIP_TO][i]]));

export function fancyText(text, style) {
    const chars = [...String(text || '')];
    if (MATH[style]) return chars.map((ch) => mathChar(ch, MATH[style])).join('');
    switch (style) {
        case 'circled': return chars.map(circled).join('');
        case 'fullwidth': return chars.map(fullwidth).join('');
        case 'small_caps': return chars.map((ch) => smallCap(ch.toLowerCase() === ch ? ch : ch.toLowerCase())).join('');
        case 'strike': return chars.map((ch) => (ch === '\n' ? ch : `${ch}̶`)).join('');
        case 'underline': return chars.map((ch) => (ch === '\n' ? ch : `${ch}̲`)).join('');
        case 'upside_down': return chars.map((ch) => flipMap.get(ch) || ch).reverse().join('');
        default: throw new Error(`Unknown style: ${style}`);
    }
}
