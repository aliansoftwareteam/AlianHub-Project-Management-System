const PREFS = Object.freeze({
  stayAwake: true,
  byClock: true,
  sounds: false,
  quiet: Object.freeze({ on: true, from: '20:00', to: '09:00' }),
  shortcut: 'CommandOrControl+Shift+Space',
});

const SETUP_STEPS = ['asleep', 'awake', 'connect', 'done'];
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const KEY = /^([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space)$/;
const MODIFIERS = ['CommandOrControl', 'Alt', 'Shift'];
const SHORTCUT_MAX = 60;

const validShortcut = (value) => {
  if (typeof value !== 'string' || !value || value.length > SHORTCUT_MAX) return false;
  const parts = value.split('+');
  const key = parts.pop();
  if (!KEY.test(key) || !parts.length || new Set(parts).size !== parts.length) return false;
  if (!parts.every((part) => MODIFIERS.includes(part))) return false;
  return parts.includes('CommandOrControl') || parts.includes('Alt');
};

/* Only known keys with a valid value survive, so a bad value from the window never reaches the settings file. */
const cleanPrefs = (patch = {}) => {
  const out = {};
  if (!patch || typeof patch !== 'object') return out;
  ['stayAwake', 'byClock', 'sounds'].forEach((key) => {
    if (typeof patch[key] === 'boolean') out[key] = patch[key];
  });
  if (patch.quiet && typeof patch.quiet === 'object') {
    const { on, from, to } = patch.quiet;
    if (typeof on === 'boolean' && TIME.test(String(from)) && TIME.test(String(to))) out.quiet = { on, from, to };
  }
  if (validShortcut(patch.shortcut)) out.shortcut = patch.shortcut;
  return out;
};

const prefsOf = (saved = {}) => ({ ...PREFS, quiet: { ...PREFS.quiet }, ...cleanPrefs(saved) });

const minutesOf = (time) => {
  const [, h, m] = TIME.exec(time) || [null, '0', '0'];
  return Number(h) * 60 + Number(m);
};

/* Quiet from `from` up to `to`; a span over midnight (20:00 to 09:00) wraps. Equal times mean never quiet. */
const isQuiet = (quiet, date = new Date()) => {
  if (!quiet || !quiet.on) return false;
  const from = minutesOf(quiet.from);
  const to = minutesOf(quiet.to);
  if (from === to) return false;
  const nowMin = date.getHours() * 60 + date.getMinutes();
  return from < to ? nowMin >= from && nowMin < to : nowMin >= from || nowMin < to;
};

/* A key press from the shortcut field, in the form Electron's globalShortcut takes. */
const shortcutFromKeys = ({ key, code, ctrlKey, altKey, shiftKey, metaKey } = {}) => {
  let main = null;
  if (/^Key[A-Z]$/.test(String(code))) main = String(code).slice(3);
  else if (/^Digit[0-9]$/.test(String(code))) main = String(code).slice(5);
  else if (code === 'Space' || key === ' ') main = 'Space';
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(String(key))) main = key;
  if (!main) return null;
  const parts = [];
  if (ctrlKey || metaKey) parts.push('CommandOrControl');
  if (altKey) parts.push('Alt');
  if (shiftKey) parts.push('Shift');
  const shortcut = [...parts, main].join('+');
  return validShortcut(shortcut) ? shortcut : null;
};

/* "Ctrl, Shift and Space". */
const shortcutWords = (shortcut, { ctrl = 'Ctrl', alt = 'Alt', shift = 'Shift', space = 'Space', and = 'and' } = {}) => {
  const names = { CommandOrControl: ctrl, Alt: alt, Shift: shift, Space: space };
  const parts = String(shortcut || '').split('+').filter(Boolean).map((part) => names[part] || part);
  if (parts.length < 2) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]}`;
};

const setupStepOf = (value) => (SETUP_STEPS.includes(value) ? value : 'asleep');

module.exports = { PREFS, SETUP_STEPS, validShortcut, cleanPrefs, prefsOf, isQuiet, shortcutFromKeys, shortcutWords, setupStepOf };
