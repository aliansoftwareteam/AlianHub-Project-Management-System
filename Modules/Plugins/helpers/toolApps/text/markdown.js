const markdownit = require('markdown-it');
const sanitizeHtml = require('sanitize-html');

const md = markdownit({ html: false, linkify: true });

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
    return sanitizeHtml(md.render(String(source || '')), ALLOWED);
}

module.exports = { markdownToHtml };
