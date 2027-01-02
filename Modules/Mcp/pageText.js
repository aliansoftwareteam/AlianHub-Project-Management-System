const { contentToEditorData, htmlToBlocks } = require('../Pages/helpers/pageContent');
const { blocksToMarkdown } = require('../Pages/helpers/blocksToMarkdown');

const PAGE_TEXT_MAX = 40000;

/* Stored rawText is a 5000-char search excerpt, so it is read only when there is no body. */
const pageText = ({ content, rawText }) => {
    const { blocks, html } = content || {};
    const saved = contentToEditorData({ blocks }).blocks;
    // htmlToBlocks reads each line as a block of its own, which cuts a tag that runs over two.
    const markdown = blocksToMarkdown(saved.length ? saved : htmlToBlocks(String(html || '').replace(/[\r\n]+/g, ' ')));
    return markdown || String(rawText || '');
};

/* `cut` tells an agent that the doc goes on, so it does not write the part it was shown back as the whole. */
const shownText = (page) => {
    const text = pageText(page);
    // The cut can fall inside a character of two units, such as an emoji.
    return { text: text.slice(0, PAGE_TEXT_MAX).replace(/[\ud800-\udbff]$/, ''), ...(text.length > PAGE_TEXT_MAX ? { cut: true } : {}) };
};

module.exports = { shownText };
