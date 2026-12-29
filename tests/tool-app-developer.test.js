jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));

const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const toolApps = require('../Modules/Mcp/toolApps');
const developer = require('../Modules/Mcp/toolApps/developer');
const registry = require('../Modules/Agents/registry');
const { scopeForTool } = require('../Modules/Mcp/scopes');
const dev = require('../Modules/Plugins/helpers/toolApps/developer');
const { yamlToJson, jsonToYaml, runRegexSafely } = require('../Modules/Plugins/helpers/toolApps/developer/server');

const C = '6f0000000000000000000c02';
const ctx = { companyId: C };
const NAMES = ['dev.json_format', 'dev.yaml_json', 'dev.base64', 'dev.hash', 'dev.uuid', 'dev.jwt_decode', 'dev.timestamp', 'dev.regex_test', 'dev.cron_explain'];
const tool = (name) => toolApps.TOOLS.find((entry) => entry.name === name);
const installed = (config = {}) => MongoDbCrudOpration.mockResolvedValue({ pluginId: 'alianhub-developer-tools', status: 'active', config });
const call = (name, args) => tool(name).run(ctx, args);
/* A JWT whose payload is {"sub":"42","iat":1700000000,"exp":4102444800} and whose signature is junk. */
const TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI0MiIsImlhdCI6MTcwMDAwMDAwMCwiZXhwIjo0MTAyNDQ0ODAwfQ.bm90LWEtc2lnbmF0dXJl';

beforeEach(() => {
    jest.clearAllMocks();
    MongoDbCrudOpration.mockResolvedValue(null);
});

describe('Developer Tools agent tools', () => {
    it('ships the nine tools, each with a docs:read scope, a written visibility reason and an agent action', () => {
        expect(developer.TOOLS.map((entry) => entry.name)).toEqual(NAMES);
        developer.TOOLS.forEach((entry) => {
            expect(entry.action).toBe(entry.name);
            expect(scopeForTool(entry.name)).toBe('docs:read');
            expect(entry.visibility).toBe('none');
            expect(entry.visibilityReason.length).toBeGreaterThanOrEqual(20);
            expect(registry.has(entry.action)).toBe(true);
            expect(tool(entry.name)).toBeTruthy();
        });
    });

    it('rates every action as a read that is offered only while the server flag is on', () => {
        const group = require('../Modules/Agents/registry/developerApp');
        expect(group.entries.map((entry) => entry.action.key)).toEqual(NAMES);
        group.entries.forEach((entry) => {
            expect(entry.action).toMatchObject({ write: false, permission: 'task.task_attachments' });
            expect(group.ratings[entry.action.key]).toMatchObject({ write: false });
        });
        const before = process.env.MCP_TOOLS_DEVELOPER;
        try {
            process.env.MCP_TOOLS_DEVELOPER = 'off';
            expect(group.entries[0].enabled()).toBe(false);
            delete process.env.MCP_TOOLS_DEVELOPER;
            expect(group.entries[0].enabled()).toBe(true);
        } finally {
            if (before === undefined) delete process.env.MCP_TOOLS_DEVELOPER; else process.env.MCP_TOOLS_DEVELOPER = before;
        }
    });

    it.each(NAMES)('refuses %s while the app is not installed, inactive or turned off for agents', async (name) => {
        MongoDbCrudOpration.mockResolvedValueOnce(null);
        await expect(call(name, {})).rejects.toMatchObject({ code: -32004, message: expect.stringMatching(/not installed/) });
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-developer-tools', status: 'inactive', config: {} });
        await expect(call(name, {})).rejects.toMatchObject({ code: -32004 });
        MongoDbCrudOpration.mockResolvedValueOnce({ pluginId: 'alianhub-developer-tools', status: 'active', config: { MCP_TOOLS_DEVELOPER: false } });
        await expect(call(name, {})).rejects.toMatchObject({ code: -32004, message: expect.stringMatching(/turned off for agents/) });
    });

    describe('while installed and on', () => {
        beforeEach(() => installed());

        it('formats, minifies and sorts JSON, and reports where it breaks', async () => {
            await expect(call('dev.json_format', { json: '{"b":1,"a":[1]}', sortKeys: true, indent: '4' })).resolves.toEqual({ valid: true, output: '{\n    "a": [\n        1\n    ],\n    "b": 1\n}' });
            await expect(call('dev.json_format', { json: '{ "a": 1 }', minify: true })).resolves.toEqual({ valid: true, output: '{"a":1}' });
            const bad = await call('dev.json_format', { json: '{\n  "a": 1,\n}' });
            expect(bad).toMatchObject({ valid: false, error: { line: 3, column: 1 } });
            await expect(call('dev.json_format', {})).rejects.toThrow(/No JSON provided/);
            await expect(call('dev.json_format', { json: 'x'.repeat(1024 * 1024 + 1) })).rejects.toThrow(/over the/);
        });

        it('converts YAML and JSON both ways', async () => {
            await expect(call('dev.yaml_json', { text: 'a: 1\nb: [x, true]', to: 'json' })).resolves.toEqual({ format: 'json', output: '{\n  "a": 1,\n  "b": [\n    "x",\n    true\n  ]\n}' });
            await expect(call('dev.yaml_json', { text: '{"a":{"b":2}}', to: 'yaml' })).resolves.toEqual({ format: 'yaml', output: 'a:\n  b: 2\n' });
            await expect(call('dev.yaml_json', { text: 'a: [1', to: 'json' })).rejects.toThrow(/YAML is not valid.*line/);
            await expect(call('dev.yaml_json', { text: '{a', to: 'yaml' })).rejects.toThrow(/JSON is not valid/);
            await expect(call('dev.yaml_json', { text: 'a: 1', to: 'toml' })).rejects.toThrow(/json or yaml/);
        });

        it('encodes and decodes Base64, URL-safe too', async () => {
            await expect(call('dev.base64', { text: 'héllo?>', mode: 'encode' })).resolves.toEqual({ output: 'aMOpbGxvPz4=' });
            await expect(call('dev.base64', { text: 'héllo?>', mode: 'encode', urlSafe: true })).resolves.toEqual({ output: 'aMOpbGxvPz4' });
            await expect(call('dev.base64', { text: 'aMOpbGxvPz4', mode: 'decode' })).resolves.toEqual({ output: 'héllo?>' });
            await expect(call('dev.base64', { text: 'a$$b', mode: 'decode' })).rejects.toThrow(/not valid Base64/);
            await expect(call('dev.base64', { text: '//79', mode: 'decode' })).rejects.toThrow(/not UTF-8/);
            await expect(call('dev.base64', { text: 'x', mode: 'flip' })).rejects.toThrow(/encode or decode/);
        });

        it('hashes with each algorithm and signs with HMAC', async () => {
            await expect(call('dev.hash', { text: 'abc' })).resolves.toMatchObject({ algorithm: 'SHA-256', hmac: false, hex: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' });
            await expect(call('dev.hash', { text: 'abc', algorithm: 'sha1' })).resolves.toMatchObject({ hex: 'a9993e364706816aba3e25717850c26c9cd0d89d' });
            const signed = await call('dev.hash', { text: 'The quick brown fox jumps over the lazy dog', hmacKey: 'key' });
            expect(signed).toMatchObject({ hmac: true, hex: 'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8' });
            await expect(call('dev.hash', { text: 'abc', algorithm: 'MD5' })).rejects.toThrow(/Unknown algorithm/);
        });

        it('generates v4, v7 and Nano IDs and caps the count', async () => {
            const v4 = await call('dev.uuid', {});
            expect(v4.ids).toHaveLength(1);
            expect(v4.ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
            const v7 = await call('dev.uuid', { kind: 'uuid7', count: 3 });
            v7.ids.forEach((id) => expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab]/));
            expect(parseInt(v7.ids[0].replace(/-/g, '').slice(0, 12), 16)).toBeLessThanOrEqual(Date.now());
            const nano = await call('dev.uuid', { kind: 'nanoid', count: 5000, size: 10 });
            expect(nano.ids).toHaveLength(1000);
            nano.ids.slice(0, 20).forEach((id) => expect(id).toMatch(/^[A-Za-z0-9_-]{10}$/));
            await expect(call('dev.uuid', { kind: 'snowflake' })).rejects.toThrow(/Unknown ID kind/);
        });

        it('decodes a JWT and says plainly that nothing was verified', async () => {
            const decoded = await call('dev.jwt_decode', { token: `Bearer ${TOKEN}` });
            expect(decoded).toMatchObject({
                header: { alg: 'HS256', typ: 'JWT' },
                payload: { sub: '42' },
                algorithm: 'HS256',
                issuedAt: '2023-11-14T22:13:20.000Z',
                expiresAt: '2100-01-01T00:00:00.000Z',
                expired: false,
                verified: false,
                warning: expect.stringMatching(/not verified/),
            });
            await expect(call('dev.jwt_decode', { token: 'abc.def' })).rejects.toThrow(/three parts/);
            await expect(call('dev.jwt_decode', { token: 'e30.bm90IGpzb24.x' })).rejects.toThrow(/payload is not JSON/);
        });

        it('converts timestamps by digit count and reads bare dates in the time zone', async () => {
            await expect(call('dev.timestamp', { value: '1700000000', timeZone: 'Asia/Kolkata' })).resolves.toMatchObject({ readAs: 'seconds', iso: '2023-11-14T22:13:20.000Z', local: '2023-11-15 03:43:20', offset: '+05:30' });
            await expect(call('dev.timestamp', { value: '1700000000123' })).resolves.toMatchObject({ readAs: 'milliseconds', unixSeconds: 1700000000 });
            await expect(call('dev.timestamp', { value: '1700000000123456' })).resolves.toMatchObject({ readAs: 'microseconds', unixMillis: 1700000000123 });
            await expect(call('dev.timestamp', { value: '2026-07-01 12:00', timeZone: 'America/New_York' })).resolves.toMatchObject({ iso: '2026-07-01T16:00:00.000Z', offset: '-04:00' });
            await expect(call('dev.timestamp', { value: '2026-03-29 02:30', timeZone: 'Europe/Berlin' })).resolves.toMatchObject({ local: '2026-03-29 03:30:00' });
            await expect(call('dev.timestamp', { value: '2026-10-25 02:30', timeZone: 'Europe/Berlin' })).resolves.toMatchObject({ iso: '2026-10-25T00:30:00.000Z', offset: '+02:00' });
            const now = await call('dev.timestamp', {});
            expect(now.readAs).toBe('now');
            expect(Math.abs(now.unixMillis - Date.now())).toBeLessThan(5000);
            await expect(call('dev.timestamp', { value: 'next tuesday' })).rejects.toThrow(/not a timestamp/);
            await expect(call('dev.timestamp', { value: '1', timeZone: 'Mars/Olympus' })).rejects.toThrow(/Unknown time zone/);
        });

        it('tests a pattern with groups and replace', async () => {
            const result = await call('dev.regex_test', { pattern: '(?<user>\\w+)@(\\w+)\\.com', flags: 'g', text: 'a@x.com, b@y.com', replacement: '$<user> at $2' });
            expect(result).toMatchObject({ count: 2, truncated: false, replaced: 'a at x, b at y' });
            expect(result.matches[1]).toEqual({ index: 9, end: 16, match: 'b@y.com', groups: ['b', 'y'], named: { user: 'b' } });
            await expect(call('dev.regex_test', { pattern: 'a', text: 'aaa' })).resolves.toMatchObject({ count: 1 });
            await expect(call('dev.regex_test', { pattern: 'x*', flags: 'g', text: 'abc' })).resolves.toMatchObject({ count: 4 });
            await expect(call('dev.regex_test', { pattern: 'a', flags: 'g', text: 'a'.repeat(50), maxMatches: 10 })).resolves.toMatchObject({ count: 10, truncated: true });
        });

        it('refuses bad patterns, oversized input, and stops catastrophic backtracking', async () => {
            await expect(call('dev.regex_test', { pattern: '(', text: 'x' })).rejects.toThrow(/not valid/);
            await expect(call('dev.regex_test', { pattern: 'a', flags: 'gx', text: 'x' })).rejects.toThrow(/not a flag/);
            await expect(call('dev.regex_test', { pattern: 'a', text: 'a'.repeat(100001) })).rejects.toThrow(/over the 100000 limit/);
            await expect(call('dev.regex_test', { pattern: 'a'.repeat(1001), text: 'a' })).rejects.toThrow(/over the 1000 limit/);
            const started = Date.now();
            await expect(call('dev.regex_test', { pattern: '^(a+)+$', text: `${'a'.repeat(40)}b` })).rejects.toThrow(/was stopped/);
            expect(Date.now() - started).toBeLessThan(5000);
        });

        it('explains a schedule and lists its next runs in a time zone', async () => {
            const result = await call('dev.cron_explain', { expression: '*/15 9-17 * * 1-5', count: 3, timeZone: 'Europe/Berlin' });
            expect(result).toMatchObject({ description: 'Every 15 minutes, from hour 9 through 17, on Monday through Friday', timeZone: 'Europe/Berlin' });
            expect(result.nextRuns).toHaveLength(3);
            await expect(call('dev.cron_explain', { expression: '@daily' })).resolves.toMatchObject({ expression: '0 0 * * *', description: 'At 00:00' });
            await expect(call('dev.cron_explain', { expression: '* * *' })).rejects.toThrow(/five fields/);
            await expect(call('dev.cron_explain', { expression: '0 25 * * *' })).rejects.toThrow(/out of range/);
        });
    });
});

describe('Developer Tools shared logic', () => {
    it('describes JSON errors with a line and column', () => {
        expect(dev.formatJson('')).toMatchObject({ ok: false });
        expect(dev.formatJson('[1,2', {})).toMatchObject({ ok: false, error: { line: 1 } });
        expect(dev.formatJson('{"a":1}', { indent: 'tab' }).output).toBe('{\n\t"a": 1\n}');
        expect(dev.describeParseError('ab\ncd', new Error('Unexpected token at position 4'))).toMatchObject({ line: 2, column: 2 });
        expect(dev.describeParseError('ab', new Error('weird'))).toMatchObject({ line: null });
    });

    it('lists what changed between two JSON documents', () => {
        const { changes } = dev.diffJson({ a: 1, b: [1, 2], c: { d: true }, 'x-y': 1 }, { a: 2, b: [1], c: { d: true, e: null }, f: 's' });
        expect(changes).toEqual([
            { path: '$.a', type: 'changed', before: 1, after: 2 },
            { path: '$.b[1]', type: 'removed', before: 2 },
            { path: '$.c.e', type: 'added', after: null },
            { path: '$.f', type: 'added', after: 's' },
            { path: '$["x-y"]', type: 'removed', before: 1 },
        ]);
        expect(dev.diffJson(1, '1').changes).toEqual([{ path: '$', type: 'changed', before: 1, after: '1' }]);
        expect(dev.diffJson({ a: [1, 2, 3] }, { a: [4, 5, 6] }, { limit: 2 })).toMatchObject({ truncated: true });
    });

    it('round-trips Base64 for every byte value', () => {
        const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
        const encoded = dev.bytesToBase64(bytes);
        expect(encoded).toBe(Buffer.from(bytes).toString('base64'));
        expect(Array.from(dev.base64ToBytes(encoded))).toEqual(Array.from(bytes));
        expect(Array.from(dev.base64ToBytes(dev.bytesToBase64(bytes, { urlSafe: true })))).toEqual(Array.from(bytes));
        expect(Array.from(dev.base64ToBytes('data:application/octet-stream;base64,AAE='))).toEqual([0, 1]);
        expect(() => dev.base64ToBytes('A')).toThrow(/length/);
    });

    it('finds the next runs of a schedule the way cron does', () => {
        const from = Date.UTC(2026, 0, 1, 0, 0);
        expect(dev.nextRuns('0 12 * * *', { from, count: 2 })).toEqual(['2026-01-01T12:00:00.000Z', '2026-01-02T12:00:00.000Z']);
        expect(dev.nextRuns('0 0 13 * 5', { from, count: 3 })).toEqual(['2026-01-02T00:00:00.000Z', '2026-01-09T00:00:00.000Z', '2026-01-13T00:00:00.000Z']);
        expect(dev.nextRuns('0 0 */10 * 1', { from, count: 2 })).toEqual(['2026-05-11T00:00:00.000Z', '2026-06-01T00:00:00.000Z']);
        expect(dev.nextRuns('0 0 29 2 *', { from, count: 1 })).toEqual(['2028-02-29T00:00:00.000Z']);
        expect(dev.nextRuns('0 0 30 2 *', { from, count: 1 })).toEqual([]);
        expect(dev.nextRuns('30 2 * * *', { from: Date.UTC(2026, 2, 28, 12), count: 2, timeZone: 'Europe/Berlin' })).toEqual(['2026-03-29T01:30:00.000Z', '2026-03-30T00:30:00.000Z']);
        expect(dev.nextRuns('0 0 * * 7', { from, count: 1 })).toEqual(['2026-01-04T00:00:00.000Z']);
        expect(dev.nextRuns('0 0 * JAN,FEB SUN-MON', { from, count: 1 })).toEqual(['2026-01-04T00:00:00.000Z']);
    });

    it('explains steps, ranges, lists and either-day schedules', () => {
        expect(dev.explainCron('5 * * * *').description).toBe('At minute 5');
        expect(dev.explainCron('0 */2 * * *').description).toBe('At minute 0, every 2 hours');
        expect(dev.explainCron('0-10 8 * * *').description).toBe('Every minute from 0 through 10, past hour 8');
        expect(dev.explainCron('0 9,17 1,15 * MON').description).toBe('At 09:00, 17:00, on day 1, 15 of the month, or on Monday');
        expect(dev.explainCron('* * * 6-8 *').description).toBe('Every minute, from June through August');
        expect(() => dev.parseCron('1-2-3 * * * *')).toThrow(/not a valid range/);
        expect(() => dev.parseCron('5-1 * * * *')).toThrow(/backwards/);
        expect(() => dev.parseCron('*/0 * * * *')).toThrow(/step/);
        expect(() => dev.parseCron('@reboot')).toThrow(/not a known shortcut/);
    });

    it('runs a regex under a vm timeout that can be shortened', () => {
        expect(() => runRegexSafely({ pattern: '^(a|a)*$', text: `${'a'.repeat(32)}b` }, { timeout: 50 })).toThrow(/50 ms/);
        expect(runRegexSafely({ pattern: 'b', text: 'abc' })).toMatchObject({ count: 1 });
    });

    it('replaces exactly as String.replace does', () => {
        const text = 'ab12 cd34';
        [['(?<w>[a-z]+)(\\d)?', "[$&|$1|$2|$<w>|$<none>|$$|$`|$'|$3|$0|$12]"], ['([a-z])|(x)', '<$1$2$01$<w>>'], ['x*', '-']].forEach(([pattern, replacement]) => {
            ['g', ''].forEach((flags) => {
                expect(runRegexSafely({ pattern, flags, text, replacement }).replaced).toBe(text.replace(new RegExp(pattern, flags), replacement));
            });
        });
    });

    it('refuses a replacement or captures that would grow past the size limit', () => {
        const text = 'a'.repeat(100000);
        expect(() => runRegexSafely({ pattern: 'a', flags: 'g', text, replacement: '$`'.repeat(500) })).toThrow(/over 5000000 characters/);
        expect(runRegexSafely({ pattern: '(?=(a*))', flags: 'g', text })).toMatchObject({ truncated: true });
    });

    it('refuses YAML whose aliases stand for more than it can write out', () => {
        const nested = (levels) => ['a0: &a0 [x,x,x,x,x,x,x,x,x]', ...Array.from({ length: levels }, (_, i) => `a${i + 1}: &a${i + 1} [${Array(9).fill(`*a${i}`).join(',')}]`)].join('\n');
        expect(() => yamlToJson(nested(8))).toThrow(/repeats its own parts/);
        expect(() => yamlToJson('a: &a [*a]')).toThrow();
        expect(JSON.parse(yamlToJson(nested(1))).a1).toHaveLength(9);
    });

    it('keeps YAML loading to plain data', () => {
        expect(() => yamlToJson('a: !!js/function "function () {}"')).toThrow(/not valid/);
        expect(yamlToJson('when: 2026-01-01')).toBe('{\n  "when": "2026-01-01"\n}');
        expect(jsonToYaml('null')).toBe('null\n');
    });

    it('draws random characters evenly from any alphabet', () => {
        const counts = {};
        dev.randomFromAlphabet(6000, 'abc').split('').forEach((c) => { counts[c] = (counts[c] || 0) + 1; });
        Object.values(counts).forEach((n) => expect(n).toBeGreaterThan(1700));
        expect(() => dev.randomFromAlphabet(5, 'aaaa')).toThrow(/two different/);
        expect(dev.entropyBits(16, 64)).toBe(96);
    });
});
