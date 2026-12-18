import markdownit from 'markdown-it';
import DOMPurify from 'dompurify';

const md = markdownit({ html: false, linkify: true, typographer: false });

export function markdownToHtml(source) {
    return DOMPurify.sanitize(md.render(String(source || '')), { USE_PROFILES: { html: true } });
}

/* DOMParser documents are inert: scripts in them never run and images never load. */
export function parseHtml(html) {
    return new DOMParser().parseFromString(String(html || ''), 'text/html');
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'IFRAME', 'OBJECT', 'SVG']);
const BLOCK = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TR', 'UL']);

export function htmlToText(html) {
    const doc = parseHtml(html);
    const parts = [];
    const walk = (node) => {
        if (node.nodeType === 3) { parts.push(node.nodeValue.replace(/\s+/g, ' ')); return; }
        if (node.nodeType !== 1 || SKIP.has(node.tagName)) return;
        if (node.tagName === 'BR') { parts.push('\n'); return; }
        const block = BLOCK.has(node.tagName);
        if (block) parts.push('\n');
        if (node.tagName === 'LI') parts.push('• ');
        if (node.tagName === 'TD' || node.tagName === 'TH') parts.push('\t');
        node.childNodes.forEach(walk);
        if (block && node.tagName !== 'LI') parts.push('\n');
    };
    walk(doc.body);
    return parts.join('')
        .split('\n')
        .map((line) => line.replace(/^[ \t]+|[ \t]+$/g, '').replace(/ {2,}/g, ' '))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

const escapeMd = (text) => text.replace(/([\\`*_[\]#<>])/g, '\\$1');
const SAFE_URL = /^(https?:|mailto:|tel:|\/|#|\.)/i;
const safeUrl = (url) => (url && SAFE_URL.test(url.trim()) ? url.trim().replace(/[()\s]/g, encodeURIComponent) : '');

function inline(node) {
    let out = '';
    node.childNodes.forEach((child) => { out += convert(child, { inline: true }); });
    return out;
}

function listItems(list, depth) {
    const ordered = list.tagName === 'OL';
    let n = Number(list.getAttribute('start')) || 1;
    const lines = [];
    list.childNodes.forEach((child) => {
        if (child.nodeType !== 1 || child.tagName !== 'LI') return;
        const marker = ordered ? `${n++}. ` : '- ';
        let text = '';
        const nested = [];
        child.childNodes.forEach((part) => {
            if (part.nodeType === 1 && (part.tagName === 'UL' || part.tagName === 'OL')) nested.push(listItems(part, depth + 1));
            else text += convert(part, { inline: true });
        });
        lines.push(`${'  '.repeat(depth)}${marker}${text.trim().replace(/\n+/g, ' ')}`);
        nested.forEach((block) => lines.push(block));
    });
    return lines.join('\n');
}

function table(node) {
    const rows = [...node.querySelectorAll('tr')].map((tr) => [...tr.children].map((cell) => inline(cell).trim().replace(/\|/g, '\\|').replace(/\n+/g, ' ')));
    if (!rows.length) return '';
    const width = Math.max(...rows.map((row) => row.length));
    const pad = (row) => [...row, ...Array(width - row.length).fill('')];
    const line = (row) => `| ${pad(row).join(' | ')} |`;
    return [line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n');
}

function convert(node, ctx = {}) {
    if (node.nodeType === 3) {
        const text = node.nodeValue.replace(/\s+/g, ' ');
        return ctx.pre ? node.nodeValue : escapeMd(text);
    }
    if (node.nodeType !== 1 || SKIP.has(node.tagName)) return '';
    const tag = node.tagName;
    const kids = () => inline(node);
    switch (tag) {
        case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6':
            return `\n\n${'#'.repeat(Number(tag[1]))} ${kids().trim()}\n\n`;
        case 'P': case 'DIV': case 'SECTION': case 'ARTICLE': case 'HEADER': case 'FOOTER': case 'MAIN':
            return `\n\n${kids().trim()}\n\n`;
        case 'BR': return '  \n';
        case 'HR': return '\n\n---\n\n';
        case 'STRONG': case 'B': { const t = kids().trim(); return t ? `**${t}**` : ''; }
        case 'EM': case 'I': { const t = kids().trim(); return t ? `*${t}*` : ''; }
        case 'DEL': case 'S': case 'STRIKE': { const t = kids().trim(); return t ? `~~${t}~~` : ''; }
        case 'CODE': return ctx.pre ? node.textContent : `\`${node.textContent.replace(/`/g, '\\`')}\``;
        case 'PRE': {
            const code = node.querySelector('code');
            const lang = (code?.className.match(/language-([\w-]+)/) || [])[1] || '';
            return `\n\n\`\`\`${lang}\n${(code || node).textContent.replace(/\n$/, '')}\n\`\`\`\n\n`;
        }
        case 'A': {
            const href = safeUrl(node.getAttribute('href'));
            const text = kids().trim();
            return href ? `[${text || href}](${href})` : text;
        }
        case 'IMG': {
            const src = safeUrl(node.getAttribute('src'));
            return src ? `![${escapeMd(node.getAttribute('alt') || '')}](${src})` : '';
        }
        case 'BLOCKQUOTE':
            return `\n\n${htmlChildrenToMarkdown(node).split('\n').map((line) => `> ${line}`.trimEnd()).join('\n')}\n\n`;
        case 'UL': case 'OL':
            return `\n\n${listItems(node, 0)}\n\n`;
        case 'TABLE':
            return `\n\n${table(node)}\n\n`;
        default:
            return kids();
    }
}

function htmlChildrenToMarkdown(root) {
    let out = '';
    root.childNodes.forEach((child) => { out += convert(child); });
    return out.replace(/[ \t]+\n/g, (m) => (m.startsWith('  ') ? '  \n' : '\n')).replace(/\n{3,}/g, '\n\n').trim();
}

export function htmlToMarkdown(html) {
    return htmlChildrenToMarkdown(parseHtml(html).body);
}
