const { MB, str, textFrom } = require('./input');
const dev = require('../../Plugins/helpers/toolApps/developer');
const { yamlToJson, jsonToYaml, runRegexSafely } = require('../../Plugins/helpers/toolApps/developer/server');

const VIS = { visibility: 'none', visibilityReason: 'Works only on the text the caller passes in, never on workspace data.' };
const MAX_TEXT = MB;
const MAX_BASE64 = 10 * MB;

const text = (value, label, maxChars = MAX_TEXT) => textFrom(value, { label, maxChars });

const TOOLS = [
    {
        name: 'dev.json_format',
        action: 'dev.json_format',
        description: 'Validates JSON and returns it formatted or minified, optionally with keys sorted. On invalid JSON returns valid:false with the error line and column. Changes nothing.',
        input: {
            type: 'object',
            properties: {
                json: { type: 'string', description: 'The JSON text, up to 1 MB' },
                indent: { type: 'string', enum: ['2', '4', 'tab'], description: 'Indentation (default 2)' },
                minify: { type: 'boolean', description: 'Return it on one line' },
                sortKeys: { type: 'boolean', description: 'Sort object keys alphabetically at every level' },
            },
            required: ['json'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const result = dev.formatJson(text(args.json, 'JSON'), { indent: str(args.indent || '2', 3), minify: args.minify === true, sortKeys: args.sortKeys === true });
            return result.ok ? { valid: true, output: result.output } : { valid: false, error: result.error };
        },
    },
    {
        name: 'dev.yaml_json',
        action: 'dev.yaml_json',
        description: 'Converts YAML to JSON or JSON to YAML. Changes nothing.',
        input: {
            type: 'object',
            properties: {
                text: { type: 'string', description: 'The YAML or JSON text, up to 1 MB' },
                to: { type: 'string', enum: ['json', 'yaml'], description: 'Target format' },
            },
            required: ['text', 'to'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const input = text(args.text, 'text');
            if (args.to === 'json') return { format: 'json', output: yamlToJson(input) };
            if (args.to === 'yaml') return { format: 'yaml', output: jsonToYaml(input) };
            throw new Error('Set "to" to json or yaml.');
        },
    },
    {
        name: 'dev.base64',
        action: 'dev.base64',
        description: 'Encodes UTF-8 text to Base64, or decodes Base64 (standard or URL-safe) back to text. Changes nothing.',
        input: {
            type: 'object',
            properties: {
                text: { type: 'string', description: 'Text to encode, or Base64 to decode' },
                mode: { type: 'string', enum: ['encode', 'decode'], description: 'Direction' },
                urlSafe: { type: 'boolean', description: 'Encode with the URL-safe alphabet and no padding' },
            },
            required: ['text', 'mode'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            if (args.mode === 'encode') return { output: dev.encodeText(text(args.text, 'text'), { urlSafe: args.urlSafe === true }) };
            if (args.mode === 'decode') return { output: dev.decodeText(text(args.text, 'Base64', MAX_BASE64)) };
            throw new Error('Set "mode" to encode or decode.');
        },
    },
    {
        name: 'dev.hash',
        action: 'dev.hash',
        description: 'Hashes text with SHA-1, SHA-256, SHA-384 or SHA-512, or signs it with HMAC when a key is given. Returns hex and Base64. Changes nothing.',
        input: {
            type: 'object',
            properties: {
                text: { type: 'string', description: 'The text to hash (UTF-8)' },
                algorithm: { type: 'string', enum: dev.ALGORITHMS, description: 'Algorithm (default SHA-256)' },
                hmacKey: { type: 'string', description: 'Secret key; when set the result is an HMAC' },
            },
            required: ['text'],
        },
        ...VIS,
        run: async (_ctx, args) => dev.hashBytes(text(args.text, 'text'), {
            algorithm: str(args.algorithm || 'SHA-256', 10),
            hmacKey: args.hmacKey === undefined ? undefined : str(args.hmacKey, 1024),
        }),
    },
    {
        name: 'dev.uuid',
        action: 'dev.uuid',
        description: 'Generates random identifiers: UUID v4, time-ordered UUID v7 or Nano ID, up to 1000 at once. Changes nothing.',
        input: {
            type: 'object',
            properties: {
                kind: { type: 'string', enum: ['uuid4', 'uuid7', 'nanoid'], description: 'Kind of ID (default uuid4)' },
                count: { type: 'integer', minimum: 1, maximum: dev.MAX_COUNT, description: 'How many (default 1)' },
                size: { type: 'integer', minimum: 2, maximum: 256, description: 'Nano ID length (default 21)' },
            },
        },
        ...VIS,
        run: async (_ctx, args) => ({ ids: dev.generateIds({ kind: str(args.kind || 'uuid4', 10), count: args.count, size: args.size }) }),
    },
    {
        name: 'dev.jwt_decode',
        action: 'dev.jwt_decode',
        description: 'Decodes a JWT and returns its header, payload and issued, not-before and expiry times. Does NOT verify the signature, so the claims are unverified and must not be trusted. Changes nothing.',
        input: {
            type: 'object',
            properties: { token: { type: 'string', description: 'The JWT, with or without a "Bearer " prefix' } },
            required: ['token'],
        },
        ...VIS,
        run: async (_ctx, args) => ({
            ...dev.decodeJwt(text(args.token, 'token', 64 * 1024)),
            warning: 'Decoded only. The signature was not verified, so these claims may be forged.',
        }),
    },
    {
        name: 'dev.timestamp',
        action: 'dev.timestamp',
        description: 'Converts a Unix timestamp (seconds, milliseconds, microseconds or nanoseconds, picked by digit count) or a date to Unix time, ISO 8601 and the wall-clock time in a time zone. Omit the value for now. Changes nothing.',
        input: {
            type: 'object',
            properties: {
                value: { type: 'string', description: 'A Unix timestamp or a date such as 2026-12-18 09:30 (read in timeZone) or an ISO 8601 string' },
                timeZone: { type: 'string', description: 'IANA time zone such as Europe/Berlin (default UTC)' },
            },
        },
        ...VIS,
        run: async (_ctx, args) => {
            const timeZone = str(args.timeZone || 'UTC', 64);
            const raw = args.value === undefined || args.value === null || args.value === '' ? null : str(args.value, 100);
            const parsed = raw === null ? { ms: Date.now(), unit: 'now' } : dev.parseTimestamp(raw, { timeZone });
            return { input: raw, readAs: parsed.unit, ...dev.describeTimestamp(parsed.ms, timeZone) };
        },
    },
    {
        name: 'dev.regex_test',
        action: 'dev.regex_test',
        description: 'Runs a JavaScript regular expression against text and returns the matches with their groups, plus the replaced text when a replacement is given. Text is capped at 100,000 characters, matches at 1000, and a run is stopped after 1 second. Changes nothing.',
        input: {
            type: 'object',
            properties: {
                pattern: { type: 'string', description: 'The pattern without slashes, up to 1000 characters' },
                flags: { type: 'string', description: 'Any of d, g, i, m, s, u, y' },
                text: { type: 'string', description: 'The text to search' },
                replacement: { type: 'string', description: 'Replacement text; $1 and $<name> refer to groups' },
                maxMatches: { type: 'integer', minimum: 1, maximum: 1000, description: 'Stop after this many matches (default 1000)' },
            },
            required: ['pattern', 'text'],
        },
        ...VIS,
        run: async (_ctx, args) => runRegexSafely({
            pattern: text(args.pattern, 'pattern', dev.LIMITS.pattern),
            flags: str(args.flags, 10),
            text: text(args.text, 'text', dev.LIMITS.text),
            replacement: args.replacement === undefined || args.replacement === null ? undefined : text(args.replacement, 'replacement', dev.LIMITS.replacement),
            maxMatches: args.maxMatches,
        }),
    },
    {
        name: 'dev.cron_explain',
        action: 'dev.cron_explain',
        description: 'Explains a five-field cron expression (or @daily-style shortcut) in plain English and lists its next run times in a time zone. Changes nothing.',
        input: {
            type: 'object',
            properties: {
                expression: { type: 'string', description: 'For example "*/15 9-17 * * 1-5"' },
                count: { type: 'integer', minimum: 1, maximum: dev.MAX_RUNS, description: 'How many next runs to list (default 5)' },
                timeZone: { type: 'string', description: 'IANA time zone the schedule runs in (default UTC)' },
            },
            required: ['expression'],
        },
        ...VIS,
        run: async (_ctx, args) => {
            const expression = text(args.expression, 'expression', 200);
            const timeZone = str(args.timeZone || 'UTC', 64);
            const { description, expression: expanded } = dev.explainCron(expression);
            return { expression: expanded, description, timeZone, nextRuns: dev.nextRuns(expression, { count: args.count, timeZone }) };
        },
    },
];

const SCOPES = Object.fromEntries(TOOLS.map((tool) => [tool.name, 'docs:read']));

module.exports = { PLUGIN: 'alianhub-developer-tools', NAME: 'Developer Tools', CONFIG_KEY: 'MCP_TOOLS_DEVELOPER', TOOLS, SCOPES };
