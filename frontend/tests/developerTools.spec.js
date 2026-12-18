import { afterEach, describe, expect, it, vi } from 'vitest';
import { config, flushPromises, mount } from '@vue/test-utils';
import en from '@/locales/en';
import { formatJson, explainCron, errorText, codedError, generateIds } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/shared';
import { yamlToJson, jsonToYaml } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/yaml';
import { formatXml, validateXml } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/xml';
import { encodeUrl, decodeUrl, parseUrl } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/url';
import { encodeEntities, decodeEntities } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/entities';
import { convertBase, parseInBase } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/numberBase';
import { buildAlphabet, generateSecrets } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/secrets';
import { formatSql } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/sql';
import { calculateSubnet } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/subnet';
import { fromOctal, toOctal, toSymbolic, fromSymbolic } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/chmod';
import { HTTP_STATUSES, searchStatuses } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/httpStatus';
import { runRegexIsolated } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/regexRunner';
import { previewValue } from '@/views/Marketplace/ToolApps/DeveloperTools/lib/options';
import DeveloperToolsApp from '@/views/Marketplace/ToolApps/DeveloperTools/DeveloperToolsApp.vue';
import JsonFormatterTool from '@/views/Marketplace/ToolApps/DeveloperTools/tools/JsonFormatterTool.vue';
import CronTool from '@/views/Marketplace/ToolApps/DeveloperTools/tools/CronTool.vue';
import ChmodTool from '@/views/Marketplace/ToolApps/DeveloperTools/tools/ChmodTool.vue';
import JwtDecoderTool from '@/views/Marketplace/ToolApps/DeveloperTools/tools/JwtDecoderTool.vue';
import RegexTesterTool from '@/views/Marketplace/ToolApps/DeveloperTools/tools/RegexTesterTool.vue';
import Base64Tool from '@/views/Marketplace/ToolApps/DeveloperTools/tools/Base64Tool.vue';

vi.mock('@/components/organisms/Shell/ShellIcon.vue', () => ({ default: { name: 'ShellIcon', render: () => null } }));

const [i18n] = config.global.plugins;
i18n.global.setLocaleMessage('en', en);
const { t } = i18n.global;
const mountTool = (component) => mount(component, { attachTo: document.body, global: { mocks: { $t: t } } });
const coded = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

let wrapper;
afterEach(() => { wrapper?.unmount(); wrapper = null; });

describe('Developer Tools shared logic, as the page imports it', () => {
    it('reaches the backend helpers through the relative import', () => {
        expect(formatJson('{"a":1}', { minify: true })).toEqual({ ok: true, output: '{"a":1}' });
        expect(generateIds({ kind: 'uuid4', count: 2 })).toHaveLength(2);
    });

    it('translates coded errors and prefixes anything else', () => {
        expect(errorText(t, codedError('chmod_octal_invalid'))).toBe(en.DevTools.err_chmod_octal_invalid);
        expect(errorText(t, codedError('number_bad_digit', { digit: '9', base: 8 }))).toBe('"9" is not a digit in base 8.');
        expect(errorText(t, new Error('boom'))).toBe('Could not finish: boom');
    });

    it('phrases a schedule in the page language', () => {
        const monthName = (n) => ['January', 'February'][n - 1];
        const { description } = explainCron('0 9 * 1,2 1-5', { t: (key, params) => t(`DevTools.cron_${key}`, params || {}), monthName, weekdayName: (n) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][n] });
        expect(description).toBe('At 09:00, on Mon through Fri, in January, February');
    });

    it('has a translation for every phrase the schedule explainer can use', async () => {
        const { EN_PHRASES } = await import('../../Modules/Plugins/helpers/toolApps/developer/cron.js');
        Object.keys(EN_PHRASES).forEach((key) => expect(en.DevTools[`cron_${key}`]).toBeTruthy());
    });
});

describe('YAML and JSON', () => {
    it('converts both ways', () => {
        expect(JSON.parse(yamlToJson('a: 1\nlist:\n  - x\n  - true\n'))).toEqual({ a: 1, list: ['x', true] });
        expect(jsonToYaml('{"a":[1,"two"]}')).toBe('a:\n  - 1\n  - two\n');
        expect(yamlToJson('')).toBe('null');
    });

    it('names the line of a YAML error and rejects bad JSON', () => {
        let error;
        try { yamlToJson('a: 1\nb: [1, 2\n'); } catch (e) { error = e; }
        expect(error.code).toBe('yaml_invalid');
        expect(error.params.line).toBeGreaterThan(1);
        expect(coded(() => jsonToYaml('{nope'))).toBe('json_invalid');
    });
});

describe('XML', () => {
    it('indents, keeps the declaration and minifies', () => {
        const source = '<?xml version="1.0"?><root a="1"><item>x &amp; y</item><empty/><!--note--></root>';
        expect(formatXml(source)).toBe('<?xml version="1.0"?>\n<root a="1">\n  <item>x &amp; y</item>\n  <empty/>\n  <!--note-->\n</root>');
        expect(formatXml(source, { indent: 'tab' })).toContain('\n\t<item>');
        expect(formatXml('<a>\n  <b>1</b>\n</a>', { minify: true })).toBe('<a><b>1</b></a>');
    });

    it('reports malformed XML and empty input', () => {
        expect(coded(() => formatXml('<a><b></a>'))).toBe('xml_invalid');
        expect(coded(() => validateXml('<a>'))).toBe('xml_invalid');
        expect(validateXml('<a/>')).toBe(true);
        expect(coded(() => formatXml('   '))).toBe('empty_input');
    });
});

describe('URLs', () => {
    it('encodes a component or a whole URL and decodes', () => {
        expect(encodeUrl('a b&c=d/é')).toBe('a%20b%26c%3Dd%2F%C3%A9');
        expect(encodeUrl('https://x.io/a b?q=1&r=2', { whole: true })).toBe('https://x.io/a%20b?q=1&r=2');
        expect(decodeUrl('a+b%20c', { plusAsSpace: true })).toBe('a b c');
        expect(coded(() => decodeUrl('%E0%A4%A'))).toBe('url_malformed');
    });

    it('splits a URL into parts and query values', () => {
        const { parts, params } = parseUrl('https://user:pw@example.com:8080/a/b?x=1&x=2&y=%20#top');
        expect(Object.fromEntries(parts.map((p) => [p.name, p.value]))).toMatchObject({ protocol: 'https:', username: 'user', hostname: 'example.com', port: '8080', pathname: '/a/b', hash: '#top' });
        expect(params).toEqual([{ name: 'x', value: '1' }, { name: 'x', value: '2' }, { name: 'y', value: ' ' }]);
        expect(coded(() => parseUrl('example.com/path'))).toBe('url_invalid');
    });
});

describe('HTML entities', () => {
    it('escapes markup and, on request, every non-ASCII character', () => {
        expect(encodeEntities('<a href="x">Tom & Jerry\'s</a>')).toBe('&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;');
        expect(encodeEntities('é😀', { nonAscii: true })).toBe('&#xE9;&#x1F600;');
    });

    it('decodes named and numeric entities and leaves unknown ones', () => {
        expect(decodeEntities('&lt;b&gt; &copy; &#169; &#xA9; &bogus; &#x110000;')).toBe('<b> © © © &bogus; &#x110000;');
    });
});

describe('number bases', () => {
    it('converts between the four bases exactly, at any length', () => {
        expect(Object.fromEntries(convertBase('255', 10).map((r) => [r.key, r.value]))).toEqual({ binary: '11111111', octal: '377', decimal: '255', hex: 'ff' });
        expect(parseInBase('0xFF_FF', 16)).toBe(65535n);
        expect(parseInBase('-0b101', 2)).toBe(-5n);
        expect(convertBase('ffffffffffffffffffff', 16).find((r) => r.key === 'decimal').value).toBe('1208925819614629174706175');
    });

    it('rejects digits outside the base and empty input', () => {
        expect(coded(() => parseInBase('128', 2))).toBe('number_bad_digit');
        expect(coded(() => parseInBase('  ', 10))).toBe('empty_input');
        expect(coded(() => parseInBase('1'.repeat(2000), 10))).toBe('number_too_long');
    });
});

describe('random strings', () => {
    it('builds the alphabet from the chosen sets', () => {
        expect(buildAlphabet({ sets: ['digits'] })).toBe('0123456789');
        expect(buildAlphabet({ sets: ['digits', 'upper'], excludeAmbiguous: true })).not.toMatch(/[01OI]/);
        expect(buildAlphabet({ sets: [], extra: 'ab' })).toBe('ab');
    });

    it('generates the asked length and count and reports the strength', () => {
        const result = generateSecrets({ length: 20, count: 3, sets: ['lower'] });
        expect(result.values).toHaveLength(3);
        result.values.forEach((value) => expect(value).toMatch(/^[a-z]{20}$/));
        expect(result.bits).toBe(Math.round(20 * Math.log2(26)));
        expect(coded(() => generateSecrets({ sets: [], extra: 'a' }))).toBe('secret_no_chars');
    });
});

describe('SQL', () => {
    it('formats a query in the chosen dialect and keyword case', async () => {
        expect(await formatSql('select a, b from t where x = 1')).toBe('SELECT\n  a,\n  b\nFROM\n  t\nWHERE\n  x = 1');
        expect(await formatSql('SELECT a FROM t', { keywordCase: 'lower', tabWidth: '4' })).toBe('select\n    a\nfrom\n    t');
        await expect(formatSql('  ')).rejects.toMatchObject({ code: 'empty_input' });
    });
});

describe('subnets', () => {
    it('works out a /24 and a dotted mask', () => {
        expect(calculateSubnet('192.168.1.10/24')).toMatchObject({ cidr: '192.168.1.0/24', netmask: '255.255.255.0', wildcard: '0.0.0.255', broadcast: '192.168.1.255', firstHost: '192.168.1.1', lastHost: '192.168.1.254', total: 256, usable: 254, private: true });
        expect(calculateSubnet('8.8.8.8 255.255.252.0')).toMatchObject({ cidr: '8.8.8.0/22', usable: 1022, private: false });
    });

    it('counts every address of a /31 and /32 as usable', () => {
        expect(calculateSubnet('10.0.0.1/31')).toMatchObject({ broadcast: null, firstHost: '10.0.0.0', lastHost: '10.0.0.1', usable: 2 });
        expect(calculateSubnet('10.0.0.1')).toMatchObject({ prefix: 32, usable: 1 });
        expect(calculateSubnet('0.0.0.0/0')).toMatchObject({ total: 4294967296, netmask: '0.0.0.0' });
    });

    it('rejects bad addresses, masks and prefixes', () => {
        expect(coded(() => calculateSubnet('300.1.1.1/24'))).toBe('ip_invalid');
        expect(coded(() => calculateSubnet('10.0.0.1 255.0.255.0'))).toBe('mask_invalid');
        expect(coded(() => calculateSubnet('10.0.0.1/40'))).toBe('prefix_invalid');
    });
});

describe('chmod', () => {
    it('turns octal into letters and back, special bits included', () => {
        expect(toSymbolic(fromOctal('755'))).toBe('rwxr-xr-x');
        expect(toSymbolic(fromOctal('4755'))).toBe('rwsr-xr-x');
        expect(toSymbolic(fromOctal('2644'))).toBe('rw-r-Sr--');
        expect(toSymbolic(fromOctal('1777'))).toBe('rwxrwxrwt');
        expect(toOctal(fromSymbolic('-rw-r--r--'))).toBe('644');
        expect(toOctal(fromSymbolic('rwsr-sr-T'))).toBe('7754');
    });

    it('rejects malformed modes', () => {
        expect(coded(() => fromOctal('789'))).toBe('chmod_octal_invalid');
        expect(coded(() => fromSymbolic('rwxrwx'))).toBe('chmod_symbolic_invalid');
    });
});

describe('HTTP status reference', () => {
    it('describes every code in en.js and finds codes by number or meaning', () => {
        HTTP_STATUSES.forEach((status) => {
            expect(en.DevTools[status.descKey.split('.')[1]]).toBeTruthy();
            expect(en.DevTools[status.classKey.split('.')[1]]).toBeTruthy();
        });
        expect(searchStatuses(HTTP_STATUSES, '404').map((s) => s.code)).toEqual([404]);
        expect(searchStatuses(HTTP_STATUSES, 'teapot').map((s) => s.code)).toEqual([418]);
        expect(searchStatuses(HTTP_STATUSES, 'slow down', (s) => t(s.descKey)).map((s) => s.code)).toEqual([429]);
        expect(searchStatuses(HTTP_STATUSES, '')).toBe(HTTP_STATUSES);
    });
});

describe('the regular expression runner', () => {
    const fakeWorker = (reply) => () => {
        const worker = { terminate: vi.fn(), postMessage: (data) => reply && setTimeout(() => worker.onmessage({ data: reply(data) }), 0) };
        return worker;
    };

    it('runs on the page when workers are missing', async () => {
        const result = await runRegexIsolated({ pattern: '\\d+', flags: 'g', text: 'a1 b22' });
        expect(result.matches.map((m) => m.match)).toEqual(['1', '22']);
    });

    it('takes a worker\'s answer and stops a worker that never answers', async () => {
        await expect(runRegexIsolated({ pattern: 'a' }, { createWorker: fakeWorker(() => ({ result: { count: 7 } })) })).resolves.toEqual({ count: 7 });
        await expect(runRegexIsolated({ pattern: '(' }, { createWorker: fakeWorker(() => ({ error: 'bad pattern' })) })).rejects.toThrow('bad pattern');
        const silent = { terminate: vi.fn(), postMessage: () => {} };
        await expect(runRegexIsolated({ pattern: 'a' }, { timeout: 20, createWorker: () => silent })).rejects.toMatchObject({ code: 'regex_timeout', params: { ms: 20 } });
        expect(silent.terminate).toHaveBeenCalled();
    });
});

describe('preview values', () => {
    it('shows JSON and cuts long values', () => {
        expect(previewValue({ a: 1 })).toBe('{"a":1}');
        expect(previewValue(undefined)).toBe('');
        expect(previewValue('x'.repeat(500), 10)).toBe(`${'"xxxxxxxxx'}…`);
    });
});

describe('the Developer Tools page', () => {
    it('lists the 19 tools with translated names and opens one', async () => {
        wrapper = mountTool(DeveloperToolsApp);
        const cards = wrapper.findAll('[data-test^="tool-card-"]');
        expect(cards).toHaveLength(19);
        expect(wrapper.text()).not.toMatch(/DevTools\./);
        await wrapper.find('[data-test="tool-card-json-format"]').trigger('click');
        await flushPromises();
        await flushPromises();
        expect(wrapper.find('[data-test="dev-json-input"]').exists()).toBe(true);
    });

    it('loads every tool component', async () => {
        const source = await import('@/views/Marketplace/ToolApps/DeveloperTools/DeveloperToolsApp.vue?raw');
        const paths = [...source.default.matchAll(/import\('(\.\/tools\/\w+\.vue)'\)/g)].map((m) => m[1]);
        expect(paths).toHaveLength(19);
        const modules = import.meta.glob('@/views/Marketplace/ToolApps/DeveloperTools/tools/*.vue');
        expect(Object.keys(modules)).toHaveLength(19);
        for (const load of Object.values(modules)) expect((await load()).default).toBeTruthy();
    }, 60000);
});

describe('tool components', () => {
    it('formats JSON and points at the error', async () => {
        wrapper = mountTool(JsonFormatterTool);
        await wrapper.find('[data-test="dev-json-input"]').setValue('{"b":1,"a":2}');
        await wrapper.find('input[type="checkbox"]').setValue(true);
        await wrapper.find('[data-test="dev-json-format"]').trigger('click');
        expect(wrapper.find('[data-test="tool-output"]').element.value).toBe('{\n  "a": 2,\n  "b": 1\n}');
        await wrapper.find('[data-test="dev-json-minify"]').trigger('click');
        expect(wrapper.find('[data-test="tool-output"]').element.value).toBe('{"a":2,"b":1}');
        await wrapper.find('[data-test="dev-json-input"]').setValue('{\n  "a": 1,\n}');
        await wrapper.find('[data-test="dev-json-format"]').trigger('click');
        expect(wrapper.find('[data-test="dev-error"]').text()).toMatch(/^Not valid JSON at line 3, column 1/);
    });

    it('explains a schedule and lists its runs', async () => {
        wrapper = mountTool(CronTool);
        await wrapper.find('[data-test="dev-cron-input"]').setValue('30 6 * * *');
        expect(wrapper.find('[data-test="dev-cron-description"]').text()).toBe('At 06:30');
        expect(wrapper.findAll('[data-test="dev-cron-runs"] li')).toHaveLength(5);
        await wrapper.find('[data-test="dev-cron-input"]').setValue('61 * * * *');
        expect(wrapper.find('[data-test="dev-error"]').text()).toMatch(/out of range/);
    });

    it('keeps the chmod grid, octal and letters in step', async () => {
        wrapper = mountTool(ChmodTool);
        expect(wrapper.find('[data-test="dev-chmod-octal"]').element.value).toBe('644');
        await wrapper.find('[data-test="dev-chmod-owner-execute"]').setValue(true);
        expect(wrapper.find('[data-test="dev-chmod-octal"]').element.value).toBe('744');
        await wrapper.find('[data-test="dev-chmod-symbolic"]').setValue('rwxr-x---');
        expect(wrapper.find('[data-test="dev-chmod-octal"]').element.value).toBe('750');
        expect(wrapper.find('[data-test="dev-chmod-group-execute"]').element.checked).toBe(true);
    });

    it('decodes a JWT and says it is not verified', async () => {
        wrapper = mountTool(JwtDecoderTool);
        expect(wrapper.find('[data-test="dev-jwt-warning"]').text()).toBe(en.DevTools.jwt_not_verified);
        await wrapper.find('[data-test="dev-jwt-input"]').setValue('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI0MiIsImV4cCI6MX0.c2ln');
        expect(wrapper.find('[data-test="dev-jwt-times"]').text()).toContain('HS256');
        expect(wrapper.find('[data-test="dev-jwt-times"]').text()).toContain(en.DevTools.jwt_expired);
        await wrapper.find('[data-test="dev-jwt-input"]').setValue('not-a-token');
        expect(wrapper.find('[data-test="dev-error"]').exists()).toBe(true);
    });

    it('tests a pattern live and highlights the matches', async () => {
        vi.useFakeTimers();
        try {
            wrapper = mountTool(RegexTesterTool);
            await wrapper.find('[data-test="dev-regex-pattern"]').setValue('o+');
            await wrapper.find('[data-test="dev-regex-text"]').setValue('foo boo');
            await vi.advanceTimersByTimeAsync(250);
            await flushPromises();
            expect(wrapper.find('[data-test="dev-regex-count"]').text()).toBe('2 matches');
            expect(wrapper.findAll('mark').map((m) => m.text())).toEqual(['oo', 'oo']);
        } finally {
            vi.useRealTimers();
        }
    });

    it('decodes Base64 to a file through the done event', async () => {
        wrapper = mountTool(Base64Tool);
        await wrapper.find('[data-test="dev-b64-input"]').setValue('héllo');
        await wrapper.find('[data-test="dev-b64-encode"]').trigger('click');
        expect(wrapper.find('[data-test="tool-output"]').element.value).toBe('aMOpbGxv');
        await wrapper.find('[data-test="dev-b64-mode-toFile"]').trigger('click');
        await wrapper.find('[data-test="dev-b64-encoded"]').setValue('data:text/plain;base64,aGk=');
        await wrapper.find('[data-test="dev-b64-to-file"]').trigger('click');
        const [[result]] = wrapper.emitted('done');
        expect(Array.from(result.data)).toEqual([104, 105]);
        expect(result).toMatchObject({ filename: 'decoded.bin', type: 'text/plain' });
    });
});
