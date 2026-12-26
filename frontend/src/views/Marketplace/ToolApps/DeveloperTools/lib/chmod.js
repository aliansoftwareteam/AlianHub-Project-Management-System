import { codedError } from './shared';

export const WHO = ['owner', 'group', 'others'];
export const RIGHTS = [{ key: 'read', bit: 4, char: 'r' }, { key: 'write', bit: 2, char: 'w' }, { key: 'execute', bit: 1, char: 'x' }];
export const SPECIAL = [{ key: 'setuid', bit: 4, who: 0, on: 's' }, { key: 'setgid', bit: 2, who: 1, on: 's' }, { key: 'sticky', bit: 1, who: 2, on: 't' }];

export const emptyMode = () => ({
    owner: { read: false, write: false, execute: false },
    group: { read: false, write: false, execute: false },
    others: { read: false, write: false, execute: false },
    setuid: false, setgid: false, sticky: false,
});

export function fromOctal(text) {
    const value = String(text || '').trim();
    if (!/^[0-7]{3,4}$/.test(value)) throw codedError('chmod_octal_invalid');
    const digits = value.padStart(4, '0').split('').map(Number);
    const mode = emptyMode();
    SPECIAL.forEach((s) => { mode[s.key] = Boolean(digits[0] & s.bit); });
    WHO.forEach((who, i) => RIGHTS.forEach((r) => { mode[who][r.key] = Boolean(digits[i + 1] & r.bit); }));
    return mode;
}

export function toOctal(mode) {
    const special = SPECIAL.reduce((sum, s) => sum + (mode[s.key] ? s.bit : 0), 0);
    const triads = WHO.map((who) => RIGHTS.reduce((sum, r) => sum + (mode[who][r.key] ? r.bit : 0), 0)).join('');
    return special ? `${special}${triads}` : triads;
}

/* Special bits show in the execute slot: s/t when execute is also set, S/T when it is not. */
export function toSymbolic(mode) {
    return WHO.map((who, i) => RIGHTS.map((r) => {
        const special = SPECIAL.find((s) => s.who === i);
        if (r.key === 'execute' && mode[special.key]) return mode[who].execute ? special.on : special.on.toUpperCase();
        return mode[who][r.key] ? r.char : '-';
    }).join('')).join('');
}

export function fromSymbolic(text) {
    let value = String(text || '').trim();
    if (value.length === 10) value = value.slice(1);
    if (!/^([r-][w-][xsS-]){2}[r-][w-][xtT-]$/.test(value)) throw codedError('chmod_symbolic_invalid');
    const mode = emptyMode();
    WHO.forEach((who, i) => {
        const triad = value.slice(i * 3, i * 3 + 3);
        mode[who].read = triad[0] === 'r';
        mode[who].write = triad[1] === 'w';
        mode[who].execute = ['x', 's', 't'].includes(triad[2]);
        const special = SPECIAL.find((s) => s.who === i);
        mode[special.key] = /[sStT]/.test(triad[2]);
    });
    return mode;
}
