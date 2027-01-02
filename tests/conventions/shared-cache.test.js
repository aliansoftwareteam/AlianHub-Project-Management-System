const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { parse } = require('@babel/parser');
const { VISITOR_KEYS } = require('@babel/types');

const ROOT = path.join(__dirname, '..', '..');
const LOCAL_CACHE_FILES = ['Config/config.js', 'Config/cache/memoryDriver.js', 'Modules/Agents/engine/egressAllowlist.js'];
const PLAIN = new Set(['durable', 'isUnavailable', 'isConfigured', 'isShared']);
/* Helpers that only clear the cache: calling one without waiting is the same mistake. */
const CLEARERS = new Set(['removeCache', 'invalidateMembershipCache', 'invalidateRoleCache', 'invalidateAgentAccountCache',
    'invalidateEnforcementMode', 'announceFields', 'clearPluginCache', 'forgetSsoOnInstance']);
const FUNCTION = /Function|ObjectMethod|ClassMethod/;

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.js'], { cwd: ROOT, maxBuffer: 1 << 26 })
    .toString().split('\n')
    .filter((file) => file && !/^(tests|frontend|admin|docs|docs-site|registry|e2e|\.claude)\//.test(file) && fs.existsSync(path.join(ROOT, file)))
    .map((file) => ({ file, source: fs.readFileSync(path.join(ROOT, file), 'utf8') }));

const isCacheModule = (node) => node && node.type === 'CallExpression' && node.callee.name === 'require'
    && /(^|\/)cache$/.test(String(node.arguments[0] && node.arguments[0].value));
const isDurable = (node) => node && node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && node.callee.property.name === 'durable';

const walk = (node, visit, ancestors = []) => {
    if (!node || typeof node.type !== 'string') return;
    visit(node, ancestors);
    ancestors.push(node);
    (VISITOR_KEYS[node.type] || []).forEach((key) => {
        const child = node[key];
        if (Array.isArray(child)) child.forEach((one) => walk(one, visit, ancestors));
        else walk(child, visit, ancestors);
    });
    ancestors.pop();
};

/* Handed on to someone who waits for it: awaited, returned, chained with a catch, or an entry of a Promise.all. */
const isWaitedFor = (node, ancestors) => {
    const parent = ancestors[ancestors.length - 1];
    if (!parent) return false;
    if (parent.type === 'AwaitExpression' || parent.type === 'ReturnStatement') return true;
    if (FUNCTION.test(parent.type)) return parent.body === node && !firesInForEach(parent, ancestors.slice(0, -1));
    if (parent.type === 'MemberExpression') return parent.object === node && ['then', 'catch', 'finally'].includes(parent.property.name);
    if (parent.type === 'ArrayExpression' || parent.type === 'SpreadElement') return true;
    if (['ConditionalExpression', 'LogicalExpression', 'ParenthesizedExpression'].includes(parent.type)) return isWaitedFor(parent, ancestors.slice(0, -1));
    return false;
};

const firesInForEach = (fn, ancestors) => {
    const call = ancestors[ancestors.length - 1];
    return Boolean(call) && call.type === 'CallExpression' && call.arguments.includes(fn)
        && call.callee.type === 'MemberExpression' && call.callee.property.name === 'forEach';
};

const cacheCallsLeftBehind = ({ file, source }) => {
    const ast = parse(source, { sourceType: 'unambiguous', allowReturnOutsideFunction: true });
    const names = new Set();
    walk(ast.program, (node) => {
        if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && (isCacheModule(node.init) || isDurable(node.init))) names.add(node.id.name);
    });
    const found = [];
    walk(ast.program, (node, ancestors) => {
        if (node.type !== 'CallExpression') return;
        const { callee } = node;
        const onCache = callee.type === 'MemberExpression' && !PLAIN.has(callee.property.name)
            && (names.has(callee.object.name) || isCacheModule(callee.object) || isDurable(callee.object));
        if (!onCache && !CLEARERS.has(callee.name || (callee.property && callee.property.name))) return;
        if (!isWaitedFor(node, ancestors)) found.push(`${file}:${node.loc.start.line} ${source.slice(node.start, node.start + 60).split('\n')[0]}`);
    });
    return found;
};

describe('the shared cache', () => {
    it('is never called without waiting for the answer, so nobody reads what is still being cleared', () => {
        const suspects = files.filter(({ file, source }) => !file.startsWith('Config/cache/') && /removeCache|Config\/cache|\/cache['"]\)|invalidate\w+\(|announceFields|clearPluginCache/.test(source));
        expect(suspects.length).toBeGreaterThan(100);
        expect(suspects.flatMap(cacheCallsLeftBehind)).toEqual([]);
    });

    it('is the only cache: the process\'s own object is used by its driver and the egress clock alone', () => {
        const users = files.filter(({ source }) => /\bmyCache\b/.test(source)).map(({ file }) => file).sort();
        expect(users).toEqual([...LOCAL_CACHE_FILES].sort());
        const own = files.filter(({ file, source }) => file !== 'Config/config.js' && /require\(\s*['"]node-cache['"]\s*\)/.test(source)).map(({ file }) => file);
        expect(own).toEqual([]);
    });

    it('gives every rate limit a counter of its own', () => {
        const limits = files.filter(({ file }) => file !== 'Config/cache/rateLimiter.js')
            .flatMap(({ source }) => [...source.matchAll(/\brateLimiter\(\s*'([^']+)'/g)].map(([, name]) => name));
        expect(limits.length).toBeGreaterThan(12);
        expect(new Set(limits).size).toBe(limits.length);
        const direct = files.filter(({ file, source }) => file !== 'Config/cache/rateLimiter.js' && /require\(\s*['"]express-rate-limit['"]\s*\)/.test(source)).map(({ file }) => file);
        expect(direct).toEqual([]);
    });
});
