'use strict';

const { CALLOUT_TONES, listItemContent, listItemChildren, taskToken } = require('./pageContent');

const TAG = /<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/gi;
const HREF = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const MARKS = { b: '**', strong: '**', i: '*', em: '*', s: '~~', del: '~~', strike: '~~' };
// Html from before the block editor reaches here as text that still holds its list and table tags.
const OPENS = { li: '\n- ', tr: '\n', td: ' | ', th: ' | ', p: '\n', div: '\n' };
const ALERTS = { info: 'NOTE', ok: 'TIP', warn: 'WARNING', danger: 'CAUTION' };

const decoded = (text) => text
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, '\'')
    .replace(/&amp;/g, '&');

/* Longer than any run of backticks in the text, so the text cannot close it. */
const fenceFor = (text, least) => '`'.repeat((text.match(/`+/g) || []).reduce((most, run) => Math.max(most, run.length + 1), least));

const label = (text) => text.replace(/[[\]]/g, '\\$&');
const link = (words, address) => `[${words}](${/[\s()<>]/.test(address) ? `<${address.replace(/[<>\n]/g, encodeURIComponent)}>` : address})`;

const addressOf = (attributes) => {
    const [, double, single] = attributes.match(HREF) || [];
    return decoded(double || single || '');
};

const markedWords = (name, address, words) => {
    if (MARKS[name]) return `${MARKS[name]}${words}${MARKS[name]}`;
    if (name === 'code') {
        const fence = fenceFor(words, 1);
        return fence.length === 1 ? `\`${words}\`` : `${fence} ${words} ${fence}`;
    }
    if (!address) return words;
    return words === label(address) ? address : link(words, address);
};

// A mark next to a space is not read as one, so the spaces go outside.
const marked = (name, address, text) => {
    const words = text.trim();
    if (!words) return text;
    const at = text.indexOf(words);
    return text.slice(0, at) + markedWords(name, address, words) + text.slice(at + words.length);
};

/* The text of one block as Markdown. Its own `*`, `_` and `#` are left as typed: this is for reading. */
const inline = (html, lineBreak = '\n') => {
    const open = [{ name: '', address: '', text: '' }];
    const isOpen = (name) => open.some((entry) => entry.name === name);
    const add = (text) => { open[open.length - 1].text += text; };
    const say = (text) => add(open.some(({ address }) => address) && !isOpen('code') ? label(decoded(text)) : decoded(text));
    const close = () => {
        const { name, address, text } = open.pop();
        add(marked(name, address, text));
    };
    const source = String(html === undefined || html === null ? '' : html);
    let at = 0;
    for (const match of source.matchAll(TAG)) {
        const [tag, closing, given, attributes] = match;
        const name = given.toLowerCase();
        say(source.slice(at, match.index));
        at = match.index + tag.length;
        if (name === 'br') add(lineBreak);
        else if (name === 'sup' || name === 'sub') add(`<${closing}${name}>`);
        else if (name === 'code' || (!isOpen('code') && (MARKS[name] || name === 'a'))) {
            if (!closing) open.push({ name, address: name === 'a' ? addressOf(attributes) : '', text: '' });
            else if (isOpen(name)) {
                while (open[open.length - 1].name !== name) close();
                close();
            }
        } else if (!closing && OPENS[name]) add(OPENS[name]);
    }
    say(source.slice(at));
    while (open.length > 1) close();
    return open[0].text.trim();
};

const indented = (text, by) => text.replace(/\n/g, `\n${' '.repeat(by)}`);
const quoted = (text) => text.split('\n').map((line) => `> ${line}`.trimEnd()).join('\n');

const listLines = (items, ordered) => (items || []).map((item, i) => {
    const mark = ordered ? `${i + 1}. ` : '- ';
    const words = [inline(listItemContent(item)), listLines(listItemChildren(item), ordered)].filter(Boolean).join('\n');
    return words && `${mark}${indented(words, mark.length)}`;
}).filter(Boolean).join('\n');

const checkLines = (items) => (items || []).map((item) => {
    const words = inline(item && item.text);
    return words && `- [${item.checked ? 'x' : ' '}] ${indented(words, 2)}`;
}).filter(Boolean).join('\n');

const tableLines = ({ content, withHeadings }) => {
    const rows = (Array.isArray(content) ? content : []).map((row) => (row || []).map((cell) => inline(cell, '<br>').replace(/\n+/g, ' ').replace(/\|/g, '\\|')));
    if (!rows.some((row) => row.some(Boolean))) return '';
    const width = rows.reduce((most, row) => Math.max(most, row.length), 0);
    const line = (cells) => `| ${cells.join(' | ')} |`;
    const [head, body] = withHeadings ? [rows[0], rows.slice(1)] : [[], rows];
    // Only the first two lines set the width; filling every row up to the widest one makes a small doc a huge answer.
    return [line(Array.from({ length: width }, (_, i) => head[i] || '')), line(Array(width).fill('---')), ...body.map(line)].join('\n');
};

const imageLine = ({ url, key, caption }) => {
    if (!url && !key) return '';
    const words = label(String(caption || '').replace(/\s+/g, ' ').trim());
    const name = words ? `Image: ${words}` : 'Image';
    return url && !/^data:/i.test(url) ? link(name, url) : `[${name}]`;
};

const blockLines = ({ type, data }) => {
    switch (type) {
        case 'header': {
            const words = inline(data.text, ' ');
            return words && `${'#'.repeat(Math.min(6, Math.max(1, Number(data.level) || 2)))} ${words}`;
        }
        case 'list': return listLines(data.items, data.style === 'ordered');
        case 'checklist': return checkLines(data.items);
        case 'code': {
            const code = String(data.code || '');
            const fence = fenceFor(code, 3);
            return code.trim() && `${fence}\n${code}\n${fence}`;
        }
        case 'quote': {
            const words = inline(data.text);
            return words && quoted(words);
        }
        case 'callout': {
            const words = inline(data.text);
            return words && quoted(`[!${ALERTS[CALLOUT_TONES.includes(data.tone) ? data.tone : 'info']}]\n${words}`);
        }
        case 'table': return tableLines(data);
        case 'delimiter': return '---';
        case 'image': return imageLine(data);
        case 'embed': {
            const source = data.source || data.embed || '';
            return source ? link(label(inline(data.caption, ' ') || source), source) : '';
        }
        case 'task': return data.taskId ? `${taskToken(data.taskId, data.taskKey)} ${data.title || ''}`.trim() : '';
        case 'taskList': return data.projectId ? `Task list: ${data.projectName || ''} (${data.statusType || 'open'})` : '';
        default: return inline(data.text);
    }
};

const blocksToMarkdown = (blocks) => (Array.isArray(blocks) ? blocks : [])
    .filter((block) => block && typeof block === 'object')
    .map((block) => blockLines({ type: block.type, data: block.data || {} }))
    .filter(Boolean)
    .join('\n\n');

module.exports = { blocksToMarkdown };
