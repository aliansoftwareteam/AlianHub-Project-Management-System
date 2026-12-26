const nodeFs = require('fs');
const os = require('os');
const path = require('path');

const MAX_BYTES = 256 * 1024;
const MAX_FOLDERS = 200;
const MAX_FILES_SEEN = 200;
const FILE_NAMES_SHOWN = 3;
const WORDS_SHOWN = 3;

/* The header lines only Claude Code acts on. `license`, `metadata` and `compatibility` do nothing there either, so leaving them out goes unsaid. */
const CLAUDE_CODE_SETTINGS = Object.freeze(['allowed-tools', 'disallowed-tools', 'model', 'effort', 'context', 'agent', 'background', 'hooks', 'paths', 'shell', 'argument-hint', 'arguments', 'user-invocable']);
const NOTE_ORDER = Object.freeze(['no_header', 'no_description', 'settings', 'files', 'fill_ins', 'commands', 'manual']);

const KEY_LINE = /^([A-Za-z0-9_][A-Za-z0-9_.-]*)[ \t]*:(?:[ \t]+(.*))?$/;
const BLOCK_START = /^([|>])(?:[1-9][+-]?|[+-][1-9]?)?[ \t]*(?:#.*)?$/;
const COLLECTION_LINE = /^(?:-(?:[ \t]|$)|[^\s#"'][^:]*:(?:[ \t]|$))/;
const LIST_ITEM = /^-(?:[ \t]|$)/;
const HEADING = /^#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;

const skillsFolder = ({ env = process.env, home = os.homedir() } = {}) => {
  const own = typeof env.CLAUDE_CONFIG_DIR === 'string' ? env.CLAUDE_CONFIG_DIR.trim() : '';
  return path.join(own || path.join(home, '.claude'), 'skills');
};

const indentOf = (line) => line.length - line.replace(/^[ \t]+/, '').length;

const fold = (lines) => {
  let out = '';
  let breaks = 0;
  lines.forEach((raw) => {
    const line = raw.trim();
    if (!line) {
      breaks += 1;
      return;
    }
    if (out) out += breaks ? '\n'.repeat(breaks) : ' ';
    out += line;
    breaks = 0;
  });
  return out;
};

const ESCAPES = { n: '\n', t: '\t', r: '', '"': '"', '\\': '\\', '/': '/', ' ': ' ', 0: '' };

const unescapeDouble = (text) => text.replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (match, code) => {
  if (code.length > 1) return String.fromCharCode(parseInt(code.slice(1), 16));
  return Object.prototype.hasOwnProperty.call(ESCAPES, code) ? ESCAPES[code] : code;
});

const quotedOf = (rest, block) => {
  const quote = rest[0];
  const text = [rest, ...block].join('\n').slice(1);
  let value = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quote === '"' && char === '\\') {
      value += char + (text[i + 1] || '');
      i += 1;
    } else if (char === quote && quote === "'" && text[i + 1] === "'") {
      value += "'";
      i += 1;
    } else if (char === quote) {
      const folded = fold(value.split('\n'));
      return quote === '"' ? unescapeDouble(folded) : folded;
    } else {
      value += char;
    }
  }
  return null;
};

const blockOf = (kind, block) => {
  const lines = [...block];
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const first = lines.find((line) => line.trim());
  if (!first) return '';
  const indent = indentOf(first);
  const content = lines.map((line) => (line.trim() ? line.slice(Math.min(indent, indentOf(line))) : ''));
  if (kind === '|') return content.join('\n').trim();
  let out = '';
  let breaks = 0;
  let wasIndented = false;
  content.forEach((line) => {
    if (!line) {
      breaks += 1;
      return;
    }
    const indented = /^[ \t]/.test(line);
    if (out) out += breaks ? '\n'.repeat(breaks) : (indented || wasIndented ? '\n' : ' ');
    out += line;
    breaks = 0;
    wasIndented = indented;
  });
  return out.trim();
};

const withoutComment = (line) => line.replace(/[ \t]+#.*$/, '');

/* A string, or null for a list, a map or anything else that isn't words. */
const scalarOf = (rest, block) => {
  if (rest.startsWith('"') || rest.startsWith("'")) return quotedOf(rest, block);
  const start = BLOCK_START.exec(rest);
  if (start) return blockOf(start[1], block);
  if (/^[[{&*!]/.test(rest)) return null;
  if (!rest) {
    const first = block.find((line) => line.trim());
    if (!first) return '';
    if (COLLECTION_LINE.test(first.trim())) return null;
  }
  return fold([rest, ...block].map(withoutComment));
};

const unquote = (text) => {
  const value = String(text || '').trim();
  return /^(["']).*\1$/.test(value) ? value.slice(1, -1) : value;
};

/* `arguments` is a list or a line of names, each one a `$name` Claude Code fills in. */
const namesOf = ({ rest, block }) => {
  let names;
  if (rest.startsWith('[')) names = withoutComment(rest).replace(/^\[|\][ \t]*$/g, '').split(',');
  else if (!rest) names = block.map((line) => /^[ \t]*-[ \t]+(.+)$/.exec(line)).filter(Boolean).map((match) => withoutComment(match[1]));
  else names = withoutComment(rest).split(/[\s,]+/);
  return names.map(unquote).filter((name) => /^[A-Za-z_]\w*$/.test(name) && name !== 'ARGUMENTS');
};

const readHeader = (lines) => {
  const values = {};
  const raw = {};
  const keys = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const match = indentOf(line) === 0 && !line.startsWith('#') ? KEY_LINE.exec(line) : null;
    let next = i + 1;
    while (next < lines.length && (!lines[next].trim() || indentOf(lines[next]) > 0 || (match && LIST_ITEM.test(lines[next])))) next += 1;
    if (match) {
      const key = match[1];
      const entry = { rest: (match[2] || '').trim(), block: lines.slice(i + 1, next) };
      if (!keys.includes(key)) keys.push(key);
      raw[key] = entry;
      values[key] = scalarOf(entry.rest, entry.block);
    }
    i = next;
  }
  return { keys, values, raw };
};

/* `release-notes` reads as "Release notes"; a name with capitals of its own keeps them. */
const wordsOf = (name) => {
  const text = String(name || '').trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z0-9]+(?:[-_]+[A-Za-z0-9]+)*$/.test(text)) return text;
  const spaced = text.replace(/[-_]+/g, ' ');
  if (/[A-Z]/.test(spaced)) return spaced;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

const firstFilled = (lines) => lines.findIndex((line) => line.trim());

const dropLine = (lines, index) => {
  const rest = lines.slice(index + 1);
  const next = firstFilled(rest);
  return next === -1 ? [] : rest.slice(next);
};

const found = (text, patterns) => {
  const hits = [];
  patterns.forEach((pattern) => {
    Array.from(text.matchAll(pattern)).forEach((match) => hits.push({ word: match[0], at: match.index }));
  });
  return hits.sort((a, b) => a.at - b.at).map((hit) => hit.word).filter((word, i, all) => all.indexOf(word) === i);
};

const shortList = (code, words) => (words.length ? [{ code, words: words.slice(0, WORDS_SHOWN), more: Math.max(0, words.length - WORDS_SHOWN) }] : []);

const isTrue = (value) => typeof value === 'string' && /^(true|yes|on)$/i.test(value.trim());

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* Claude Code's own reading: a header only when `---` is the first line, the name from the folder and what it's for from the first line when the header doesn't say. */
const parseSkillText = (raw, { fallback = '', fallbackFrom = 'folder' } = {}) => {
  const text = String(raw === undefined || raw === null ? '' : raw).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return { outcome: 'refused', reason: 'empty' };
  let lines = text.split('\n');
  let header = null;
  if (/^---[ \t]*$/.test(lines[0])) {
    const end = lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)[ \t]*$/.test(line));
    if (end === -1) return { outcome: 'refused', reason: 'header_open' };
    header = readHeader(lines.slice(1, end));
    lines = lines.slice(end + 1);
  }
  const values = header ? header.values : {};
  const said = (key) => (typeof values[key] === 'string' ? values[key].trim() : '');

  let name = '';
  const top = firstFilled(lines);
  const heading = top === -1 ? null : HEADING.exec(lines[top].trim());
  if (heading && heading[1].trim()) {
    name = heading[1].trim();
    lines = dropLine(lines, top);
  }
  let nameFrom = 'heading';
  if (!name) {
    nameFrom = said('name') ? 'name' : fallbackFrom;
    name = wordsOf(said('name') || fallback);
  }

  let about = said('description');
  let fromFirstLine = false;
  if (!about) {
    const first = firstFilled(lines);
    if (first !== -1) {
      about = lines[first].trim().replace(/^#+[ \t]*/, '');
      lines = dropLine(lines, first);
      fromFirstLine = true;
    }
  }
  const description = [about, said('when_to_use')].filter(Boolean).join('\n');
  const instructions = lines.join('\n').trim();

  const notes = [];
  if (!header && nameFrom !== 'heading') notes.push({ code: 'no_header', name: nameFrom });
  else if (fromFirstLine) notes.push({ code: 'no_description' });
  const settings = header ? header.keys.filter((key) => CLAUDE_CODE_SETTINGS.includes(key)) : [];
  if (settings.length) notes.push({ code: 'settings', keys: settings });
  const positional = Boolean(header) && (header.keys.includes('arguments') || header.keys.includes('argument-hint'));
  const named = header && header.raw.arguments ? namesOf(header.raw.arguments) : [];
  const seen = `${description}\n${instructions}`;
  notes.push(...shortList('fill_ins', found(seen, [
    /\$ARGUMENTS(?:\[\d+\])?/g,
    /\$\{CLAUDE_[A-Z0-9_]+\}/g,
    ...(positional ? [/\$\d+\b/g] : []),
    ...named.map((word) => new RegExp(`\\$${escapeRegExp(word)}\\b`, 'g')),
  ])));
  notes.push(...shortList('commands', found(seen, [/!`[^`\n]+`/g])));
  if (isTrue(values['disable-model-invocation'])) notes.push({ code: 'manual' });

  return { outcome: 'ok', skill: { name, description, instructions, notes } };
};

const byText = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

const isFolderAt = (fs, place, entry) => {
  if (entry.isDirectory()) return true;
  if (!entry.isSymbolicLink()) return false;
  try {
    return fs.statSync(path.join(place, entry.name)).isDirectory();
  } catch (error) {
    return false;
  }
};

/* The other files a skill keeps beside its SKILL.md, such as scripts and references, two folders deep. */
const otherFiles = (fs, folder, ownName) => {
  const seen = [];
  const walk = (place, depth) => {
    let entries = [];
    try {
      entries = fs.readdirSync(place, { withFileTypes: true });
    } catch (error) {
      return;
    }
    entries.filter((entry) => !entry.name.startsWith('.')).sort((a, b) => byText(a.name, b.name)).forEach((entry) => {
      if (seen.length >= MAX_FILES_SEEN) return;
      const full = path.join(place, entry.name);
      if (isFolderAt(fs, place, entry)) {
        if (depth < 2) walk(full, depth + 1);
      } else if (depth > 1 || entry.name.toLowerCase() !== ownName) {
        seen.push(path.relative(folder, full));
      }
    });
  };
  walk(folder, 1);
  return seen;
};

const isSkillFile = (file) => path.basename(file).toLowerCase() === 'skill.md';

const shownName = (file) => {
  const folder = path.basename(path.dirname(file));
  return isSkillFile(file) && folder ? path.join(folder, path.basename(file)) : path.basename(file);
};

const readSkillFile = ({ fs = nodeFs, file, others = true } = {}) => {
  const chosen = String(file || '');
  const where = path.dirname(chosen);
  const refusal = (reason) => ({ outcome: 'refused', reason, file: shownName(chosen) });
  let bytes;
  try {
    const stat = fs.statSync(chosen);
    if (!stat.isFile()) return refusal('unreadable');
    if (stat.size > MAX_BYTES) return refusal('too_big');
    bytes = fs.readFileSync(chosen);
  } catch (error) {
    return refusal('unreadable');
  }
  if (bytes.length > MAX_BYTES) return refusal('too_big');
  if (bytes.includes(0)) return refusal('not_text');
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    return refusal('not_text');
  }
  const skillFile = isSkillFile(chosen);
  const parsed = parseSkillText(text, skillFile
    ? { fallback: path.basename(where), fallbackFrom: 'folder' }
    : { fallback: path.basename(chosen, path.extname(chosen)), fallbackFrom: 'file' });
  if (parsed.outcome !== 'ok') return refusal(parsed.reason);
  const notes = [...parsed.skill.notes];
  if (skillFile && others) {
    const extra = otherFiles(fs, where, path.basename(chosen).toLowerCase());
    if (extra.length) notes.push({ code: 'files', count: extra.length, names: extra.slice(0, FILE_NAMES_SHOWN) });
  }
  notes.sort((a, b) => NOTE_ORDER.indexOf(a.code) - NOTE_ORDER.indexOf(b.code));
  return { outcome: 'ok', skill: { ...parsed.skill, file: shownName(chosen), notes } };
};

/* Every skill in Claude Code's own folder. A folder without a SKILL.md, or with one the app can't use, is named instead of listed. */
const listSkills = ({ fs = nodeFs, folder = skillsFolder() } = {}) => {
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch (error) {
    return { outcome: 'ok', folder, skills: [], leftOut: [], cantUse: [] };
  }
  const skills = [];
  const leftOut = [];
  const cantUse = [];
  entries.filter((entry) => !entry.name.startsWith('.') && isFolderAt(fs, folder, entry)).map((entry) => entry.name).sort(byText).slice(0, MAX_FOLDERS).forEach((key) => {
    const place = path.join(folder, key);
    let inside = [];
    try {
      inside = fs.readdirSync(place);
    } catch (error) {
      cantUse.push(key);
      return;
    }
    const own = inside.find((entry) => entry.toLowerCase() === 'skill.md');
    if (!own) {
      leftOut.push(key);
      return;
    }
    const file = path.join(place, own);
    const read = readSkillFile({ fs, file, others: false });
    if (read.outcome === 'ok') skills.push({ key, name: read.skill.name, description: read.skill.description, path: file });
    else cantUse.push(key);
  });
  skills.sort((a, b) => byText(a.name, b.name));
  return { outcome: 'ok', folder, skills, leftOut, cantUse };
};

module.exports = { MAX_BYTES, CLAUDE_CODE_SETTINGS, skillsFolder, parseSkillText, readSkillFile, listSkills, wordsOf };
