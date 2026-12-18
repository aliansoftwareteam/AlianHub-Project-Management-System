import { codedError } from './shared';

function parseIp(text) {
    const parts = String(text).trim().split('.');
    if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) throw codedError('ip_invalid', { ip: String(text).trim() });
    return parts.reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0);
}

export const ipToString = (n) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.');
const maskOf = (prefix) => (prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);

function prefixFromMask(mask) {
    const inverted = ~mask >>> 0;
    if ((inverted & (inverted + 1)) !== 0) throw codedError('mask_invalid', { mask: ipToString(mask) });
    return 32 - Math.log2(inverted + 1);
}

const PRIVATE = [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16]];

/* Accepts "10.0.0.7/22" or an address followed by a dotted mask. /31 and /32 follow RFC 3021: every address is usable. */
export function calculateSubnet(input) {
    const text = String(input || '').trim();
    if (!text) throw codedError('empty_input');
    const [addressText, rest] = text.split(/\s*\/\s*|\s+/);
    const address = parseIp(addressText);
    let prefix = 32;
    if (rest !== undefined && rest !== '') {
        if (/^\d{1,2}$/.test(rest)) prefix = Number(rest);
        else prefix = prefixFromMask(parseIp(rest));
    }
    if (prefix < 0 || prefix > 32) throw codedError('prefix_invalid');
    const mask = maskOf(prefix);
    const network = (address & mask) >>> 0;
    const broadcast = (network | (~mask >>> 0)) >>> 0;
    const total = 2 ** (32 - prefix);
    const tiny = prefix >= 31;
    const kind = PRIVATE.find(([base, bits]) => ((address & maskOf(bits)) >>> 0) === parseIp(base));
    return {
        address: ipToString(address),
        cidr: `${ipToString(network)}/${prefix}`,
        prefix,
        netmask: ipToString(mask),
        wildcard: ipToString(~mask >>> 0),
        network: ipToString(network),
        broadcast: tiny ? null : ipToString(broadcast),
        firstHost: ipToString(tiny ? network : network + 1),
        lastHost: ipToString(tiny ? broadcast : broadcast - 1),
        total,
        usable: tiny ? total : total - 2,
        private: Boolean(kind),
    };
}
