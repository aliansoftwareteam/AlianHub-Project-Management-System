const markdownit = require('markdown-it');
const sanitizeHtml = require('sanitize-html');

const md = markdownit({ html: false, linkify: true });
const mdPlainUrls = markdownit({ html: false, linkify: false });

/* Link detection rescans an unbroken run for every URL in it, so a megabyte without a space takes minutes. */
const LONGEST_RUN = 5000;
const renderer = (text) => (text.split(/\s+/).some((run) => run.length > LONGEST_RUN) ? mdPlainUrls : md);

const ALLOWED = {
    allowedTags: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'strong', 'em', 's', 'del', 'code', 'pre', 'blockquote',
        'ul', 'ol', 'li', 'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
    allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'title'], ol: ['start'], code: ['class'], th: ['style'], td: ['style'] },
    allowedStyles: { th: { 'text-align': [/^(left|right|center)$/] }, td: { 'text-align': [/^(left|right|center)$/] } },
    allowedClasses: { code: [/^language-[\w-]+$/] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
};

/* markdown-it with raw HTML off already escapes tags; sanitize-html is the second fence for links and attributes. */
function markdownToHtml(source) {
    const text = String(source || '');
    return sanitizeHtml(renderer(text).render(text), ALLOWED);
}

module.exports = { markdownToHtml };
