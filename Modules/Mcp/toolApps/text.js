/* Agent versions of Text Tools. Each tool needs a matching action in Modules/Agents/registry/textApp.js and a scope here. */
const { MB, str, textFrom } = require('./input');
const text = require('../../Plugins/helpers/toolApps/text/transform');
const { compare } = require('../../Plugins/helpers/toolApps/text/diff');
const { markdownToHtml } = require('../../Plugins/helpers/toolApps/text/markdown');

const MAX_TEXT = MB;
const VIS = { visibility: 'none', visibilityReason: 'Works only on the text the caller passes in, not on workspace data.' };

const input = (value, label = 'text', maxChars = MAX_TEXT) => textFrom(value, { label, maxChars });

const listOf = (value, label, allowed) => {
    const list = Array.isArray(value) ? value : (value === undefined || value === null || value === '' ? [] : [value]);
    if (list.length > 20) throw new Error(`Send at most 20 ${label}.`);
    const names = list.map((entry) => str(entry, 40).trim());
    const unknown = names.filter((name) => !allowed.includes(name));
    if (unknown.length) throw new Error(`Unknown ${label}: ${unknown.join(', ')}. Use any of: ${allowed.join(', ')}.`);
    return names;
};

const TOOLS = [
    {
        name: 'text.stats',
        action: 'text.stats',
        description: 'Counts words, characters, sentences, paragraphs and lines in a text, with reading and speaking time in minutes. Changes nothing.',
        input: { type: 'object', properties: { text: { type: 'string', description: 'The text to count, up to 1 MB' } }, required: ['text'] },
        ...VIS,
        run: async (_ctx, args) => text.textStats(input(args.text)),
    },
    {
        name: 'text.case',
        action: 'text.case',
        description: 'Converts a text to another case: upper, lower, title, sentence, camel, pascal, snake, kebab, constant, dot or path. Returns the converted text.',
        input: {
            type: 'object',
            properties: {
                text: { type: 'string', description: 'The text to convert' },
                to: { type: 'string', enum: text.CASES, description: 'The case to convert to' },
            },
            required: ['text', 'to'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const to = str(args.to, 20).trim();
            if (!text.CASES.includes(to)) throw new Error(`Unknown case "${to}". Use one of: ${text.CASES.join(', ')}.`);
            return { result: text.convertCase(input(args.text), to) };
        },
    },
    {
        name: 'text.lines',
        action: 'text.lines',
        description: 'Runs line operations in order on a text: trim, remove_empty, dedupe, sort_asc, sort_desc, sort_natural, sort_length, reverse, number. Returns the new text and its line count.',
        input: {
            type: 'object',
            properties: {
                text: { type: 'string', description: 'The text, one item per line' },
                operations: { type: 'array', items: { type: 'string', enum: text.LINE_OPS }, description: 'Operations to apply, in order' },
                caseSensitive: { type: 'boolean', description: 'Treat lines that differ only in case as different when removing duplicates (default false)' },
            },
            required: ['text', 'operations'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const body = input(args.text);
            const ops = listOf(args.operations, 'operations', text.LINE_OPS);
            if (!ops.length) throw new Error(`Name at least one operation: ${text.LINE_OPS.join(', ')}.`);
            const lines = text.applyLineOps(body, ops, { caseSensitive: args.caseSensitive === true });
            return { result: lines.join('\n'), lines: lines.length };
        },
    },
    {
        name: 'text.diff',
        action: 'text.diff',
        description: 'Compares two texts line by line. Returns counts of added, removed and unchanged lines and a diff with a few lines of context around each change ("+" added, "-" removed, "@@" skipped lines). Each text may be up to 200,000 characters.',
        input: {
            type: 'object',
            properties: {
                a: { type: 'string', description: 'The original text' },
                b: { type: 'string', description: 'The changed text' },
                ignoreCase: { type: 'boolean', description: 'Ignore differences in case' },
                ignoreWhitespace: { type: 'boolean', description: 'Ignore differences in spaces' },
                context: { type: 'integer', description: 'Unchanged lines to show around each change, 0–20 (default 3)' },
            },
            required: ['a', 'b'],
        },
        ...VIS,
        run: async (_ctx, args) => compare(input(args.a, 'text "a"'), input(args.b, 'text "b"'), {
            ignoreCase: args.ignoreCase === true,
            ignoreWhitespace: args.ignoreWhitespace === true,
            context: Number.isInteger(args.context) ? args.context : undefined,
        }),
    },
    {
        name: 'text.markdown_html',
        action: 'text.markdown_html',
        description: 'Converts Markdown to sanitized HTML. Raw HTML in the Markdown is escaped, not passed through, and links keep only http, https, mailto and tel addresses.',
        input: { type: 'object', properties: { markdown: { type: 'string', description: 'The Markdown, up to 1 MB' } }, required: ['markdown'] },
        ...VIS,
        run: async (_ctx, args) => ({ html: markdownToHtml(input(args.markdown, 'markdown')) }),
    },
    {
        name: 'text.extract',
        action: 'text.extract',
        description: 'Finds emails, urls, numbers, hashtags, mentions and phone numbers in a text. Returns up to 1,000 of each kind, duplicates removed unless unique is false.',
        input: {
            type: 'object',
            properties: {
                text: { type: 'string', description: 'The text to search' },
                kinds: { type: 'array', items: { type: 'string', enum: text.EXTRACT_KINDS }, description: 'Kinds to find (default all)' },
                unique: { type: 'boolean', description: 'Remove duplicates (default true)' },
            },
            required: ['text'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const body = input(args.text);
            const kinds = listOf(args.kinds, 'kinds', text.EXTRACT_KINDS);
            return text.extract(body, kinds.length ? kinds : text.EXTRACT_KINDS, { unique: args.unique !== false });
        },
    },
];

const SCOPES = Object.fromEntries(TOOLS.map((tool) => [tool.name, 'docs:read']));

module.exports = { PLUGIN: 'alianhub-text-tools', NAME: 'Text Tools', CONFIG_KEY: 'MCP_TOOLS_TEXT', TOOLS, SCOPES };
