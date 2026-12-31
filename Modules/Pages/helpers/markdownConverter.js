'use strict';

const { EDITOR_VERSION, escapeHtml } = require('./pageContent');
const { LINK_URL } = require('../../Tasks/helpers/richTextAllowlist');

// The header tool offers levels 1 to 3 and draws any other as its default.
const DEEPEST_HEADING = 3;
const TASK_ITEM = /^\[([ xX])\]\s+/;
const ALERT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br>)?/i;
const ALERT_TONES = { note: 'info', important: 'info', tip: 'ok', warning: 'warn', caution: 'danger' };

/* Link detection rescans an unbroken run for every URL in it, so a megabyte without a space takes minutes. */
const LONGEST_RUN = 5000;

const isInLink = (tokens, i) => tokens.slice(0, i).reverse().find(({ type }) => type.startsWith('link_'))?.type === 'link_open';

const parserWith = (markdownit, linkify) => {
    // The editor has no strikethrough: it drops the tag on the next edit, and "do ~~not~~ ship" would read "do not ship".
    const md = markdownit({ html: false, breaks: true, linkify }).disable('strikethrough');
    // An address a saved doc cannot link to stays as written; as a link it would be lost, and a line such as
    // `[Status]: Done`, which Markdown reads as the address of a link named Status, would vanish.
    md.validateLink = (url) => LINK_URL.test(url);
    // `readme.md` and `node.js` are file names here, not web addresses.
    md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
    const { rules } = md.renderer;
    // Written as the editor's own bold, italic and inline code tools write them.
    Object.assign(rules, {
        strong_open: () => '<b>',
        strong_close: () => '</b>',
        em_open: () => '<i>',
        em_close: () => '</i>',
        softbreak: () => '<br>',
        hardbreak: () => '<br>',
        code_inline: (tokens, i) => `<code class="inline-code">${escapeHtml(tokens[i].content)}</code>`,
        // A picture loads as soon as the doc opens, which would tell its host who reads it; a link waits for a click.
        image: (tokens, i) => {
            const address = escapeHtml(tokens[i].attrGet('src'));
            const words = escapeHtml(tokens[i].content) || address;
            return isInLink(tokens, i) ? words : `<a href="${address}">${words}</a>`;
        },
    });
    return md;
};

/* markdown-it's flat token stream as a tree: each node is an opening token with what it holds. */
const treeOf = (tokens) => {
    const root = { children: [] };
    const open = [root];
    tokens.forEach((token) => {
        if (token.nesting === -1) {
            open.pop();
            return;
        }
        const node = { type: token.type.replace(/_open$/, ''), token, children: [] };
        open[open.length - 1].children.push(node);
        if (token.nesting === 1) open.push(node);
    });
    return root.children;
};

const isList = (node) => node.type === 'bullet_list' || node.type === 'ordered_list';

/* A quote and a callout hold one run of text, so the blocks inside them become its lines. */
const linesOf = ({ type, data }) => {
    const itemLines = (items, depth) => items.flatMap((item, i) => [
        `${'&nbsp;'.repeat(4 * depth)}${data.style === 'ordered' ? `${i + 1}.` : '•'} ${item.content}`,
        ...itemLines(item.items, depth + 1),
    ]);
    switch (type) {
        case 'list': return itemLines(data.items, 0);
        case 'checklist': return data.items.map((item) => `${item.checked ? '☑' : '☐'} ${item.text}`);
        case 'table': return data.content.map((row) => row.join(' | '));
        case 'code': return data.code.split('\n').map(escapeHtml);
        case 'header': return [`<b>${data.text}</b>`];
        default: return data.text ? [data.text] : [];
    }
};
const textOf = (blocks) => blocks.flatMap(linesOf).join('<br>');

function blocksFrom(source, md) {
    const env = {};
    const inline = (node) => {
        const { children } = (node.children.find((child) => child.type === 'inline') || { token: { children: [] } }).token;
        return md.renderer.renderInline(children, md.options, env);
    };

    /* What an item holds besides its words and its own lists has no place in a list block, so the list stops there and
     * goes on after it. */
    const listBlocks = (list) => {
        const itemOf = (node, after) => {
            const words = [];
            const items = [];
            node.children.forEach((child) => {
                if (child.type === 'paragraph') words.push(inline(child));
                else if (isList(child)) items.push(...child.children.map((inner) => itemOf(inner, after)));
                else after.push(...blocksOf(child));
            });
            return { content: words.join('<br>'), items };
        };
        const flatten = (some) => some.flatMap((item) => [item, ...flatten(item.items)]);
        const blockOf = (items) => {
            const every = flatten(items);
            // The checklist tool has one level, and boxes to tick are worth more than their indent.
            return every.every((item) => TASK_ITEM.test(item.content))
                ? { type: 'checklist', data: { items: every.map(({ content }) => ({ text: content.replace(TASK_ITEM, ''), checked: /^\[x/i.test(content) })) } }
                : { type: 'list', data: { style: list.type === 'ordered_list' ? 'ordered' : 'unordered', items } };
        };
        const blocks = [];
        let items = [];
        list.children.forEach((node) => {
            const after = [];
            items.push(itemOf(node, after));
            if (!after.length) return;
            blocks.push(blockOf(items), ...after);
            items = [];
        });
        return items.length ? [...blocks, blockOf(items)] : blocks;
    };

    const quoteBlock = (node) => {
        const text = textOf(node.children.flatMap(blocksOf));
        const alert = text.match(ALERT);
        return alert
            ? { type: 'callout', data: { text: text.slice(alert[0].length), tone: ALERT_TONES[alert[1].toLowerCase()] } }
            : { type: 'quote', data: { text } };
    };

    function blocksOf(node) {
        switch (node.type) {
            case 'heading': return [{ type: 'header', data: { text: inline(node), level: Math.min(Number(node.token.tag[1]), DEEPEST_HEADING) } }];
            case 'paragraph': return [{ type: 'paragraph', data: { text: inline(node) } }];
            case 'bullet_list':
            case 'ordered_list': return listBlocks(node);
            case 'fence':
            case 'code_block': return [{ type: 'code', data: { code: node.token.content.replace(/\n$/, '') } }];
            case 'blockquote': return [quoteBlock(node)];
            case 'hr': return [{ type: 'delimiter', data: {} }];
            case 'table': {
                const content = node.children.flatMap((part) => part.children).map((row) => row.children.map(inline));
                return [{ type: 'table', data: { withHeadings: true, content } }];
            }
            default: return [];
        }
    }

    return treeOf(md.parse(source, env)).flatMap(blocksOf);
}

/* The web app shares this file and is built without the server's packages, so each side hands in its own markdown-it. */
module.exports = (markdownit) => {
    const linking = parserWith(markdownit, true);
    const plainUrls = parserWith(markdownit, false);
    const markdownToBlocks = (markdown) => {
        const source = String(markdown || '');
        return blocksFrom(source, source.split(/\s+/).some((run) => run.length > LONGEST_RUN) ? plainUrls : linking);
    };
    const markdownToEditorData = (markdown) => ({ time: Date.now(), blocks: markdownToBlocks(markdown), version: EDITOR_VERSION });
    return { markdownToBlocks, markdownToEditorData };
};
