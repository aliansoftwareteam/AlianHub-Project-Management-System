const mockSites = {};

jest.mock('../Modules/Agents/engine/safeFetch', () => ({
    safeFetch: jest.fn(async (url, opts = {}) => {
        const site = mockSites[url];
        if (site instanceof Error) throw site;
        if (!site) return { status: 404, headers: {}, body: '', bytes: 0 };
        const buffer = Buffer.isBuffer(site.body) ? site.body : Buffer.from(String(site.body));
        if (opts.maxBytes && buffer.length > opts.maxBytes) throw new Error('response is larger than the size cap');
        return { status: site.status || 200, headers: {}, body: buffer.toString('utf8'), bytes: buffer.length, ...(opts.buffer ? { buffer } : {}) };
    }),
}));

/* The icon of a custom app (the picture its address shows the world): found without sending anything but a GET to a
 * public address, kept as a data address, and refused when it is not a small, harmless picture. */

const { safeFetch } = require('../Modules/Agents/engine/safeFetch');
const icon = require('../Modules/Connectors/customIcon');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const PNG_URI = `data:image/png;base64,${PNG.toString('base64')}`;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>';

beforeEach(() => {
    Object.keys(mockSites).forEach((key) => delete mockSites[key]);
    safeFetch.mockClear();
});

describe('where an icon is looked for', () => {
    it('tries the server host, then its parent, and not a public suffix', () => {
        expect(icon.parentOf('mcp.linear.app')).toBe('linear.app');
        expect(icon.parentOf('a.b.example.com')).toBe('b.example.com');
        expect(icon.parentOf('linear.app')).toBe('');
        expect(icon.parentOf('mcp.example.co.uk')).toBe('example.co.uk');
        expect(icon.parentOf('example.co.uk')).toBe('');
        expect(icon.parentOf('10.0.0.1')).toBe('');
    });

    it('takes /favicon.ico of the host first', async () => {
        mockSites['https://mcp.team.test/favicon.ico'] = { body: PNG };
        expect(await icon.find('mcp.team.test')).toBe(PNG_URI);
        expect(safeFetch).toHaveBeenCalledTimes(1);
        expect(safeFetch.mock.calls[0][1]).toMatchObject({ method: 'get', buffer: true });
    });

    it('follows the page\'s own icon link when /favicon.ico is not there', async () => {
        mockSites['https://mcp.team.test/'] = { body: '<html><head><link rel="stylesheet" href="/a.css"><link rel="icon" type="image/png" href="/static/i.png"></head></html>' };
        mockSites['https://mcp.team.test/static/i.png'] = { body: PNG };
        expect(await icon.find('mcp.team.test')).toBe(PNG_URI);
    });

    it('falls back to the parent domain', async () => {
        mockSites['https://team.test/favicon.ico'] = { body: PNG };
        expect(await icon.find('mcp.team.test')).toBe(PNG_URI);
    });

    it('does not follow a link that is not https', async () => {
        mockSites['https://mcp.team.test/'] = { body: '<link rel="icon" href="http://mcp.team.test/i.png">' };
        mockSites['http://mcp.team.test/i.png'] = { body: PNG };
        expect(await icon.find('mcp.team.test')).toBe('');
    });

    it('finds nothing, and no error, when every address fails', async () => {
        mockSites['https://mcp.team.test/favicon.ico'] = new Error('private address');
        expect(await icon.find('mcp.team.test')).toBe('');
    });
});

describe('what counts as an icon', () => {
    it.each([
        ['an HTML page answered for the icon', '<html><body>Not found</body></html>'],
        ['a script', 'alert(1)'],
        ['a picture over 48 KB', Buffer.concat([PNG, Buffer.alloc(49 * 1024)])],
        ['an SVG with a script', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
        ['an SVG with an event handler', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'],
    ])('leaves out %s', async (_name, body) => {
        mockSites['https://mcp.team.test/favicon.ico'] = { body };
        expect(await icon.find('mcp.team.test')).toBe('');
    });

    it('keeps a plain SVG, and an answer that is not a 200 is no icon', async () => {
        mockSites['https://mcp.team.test/favicon.ico'] = { status: 403, body: PNG };
        mockSites['https://team.test/favicon.ico'] = { body: SVG };
        expect(await icon.find('mcp.team.test')).toBe(`data:image/svg+xml;base64,${Buffer.from(SVG).toString('base64')}`);
    });

    it('recognises PNG, GIF, JPEG, WebP and ICO by their first bytes', () => {
        expect(icon.typeOf(PNG)).toBe('image/png');
        expect(icon.typeOf(Buffer.from('GIF89a'))).toBe('image/gif');
        expect(icon.typeOf(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
        expect(icon.typeOf(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]))).toBe('image/webp');
        expect(icon.typeOf(Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01]))).toBe('image/x-icon');
        expect(icon.typeOf(Buffer.from('plain text'))).toBe('');
    });
});

describe('when a server is asked again', () => {
    it('asks a server with no icon only if it was never asked, not for a week, or by an older finder', () => {
        const day = 24 * 60 * 60 * 1000;
        const finder = icon.FINDER;
        expect(icon.needsIcon({})).toBe(true);
        expect(icon.needsIcon({ iconCheckedAt: new Date(Date.now() - day), iconFinder: finder })).toBe(false);
        expect(icon.needsIcon({ iconCheckedAt: new Date(Date.now() - 8 * day), iconFinder: finder })).toBe(true);
        expect(icon.needsIcon({ iconCheckedAt: new Date(Date.now() - day), iconFinder: finder - 1 })).toBe(true);
        expect(icon.needsIcon({ icon: PNG_URI })).toBe(false);
    });

    it('reads a large home page for its icon link', async () => {
        mockSites['https://mcp.team.test/'] = { body: `<link rel="icon" href="/i.png">${'x'.repeat(200 * 1024)}` };
        mockSites['https://mcp.team.test/i.png'] = { body: PNG };
        expect(await icon.find('mcp.team.test')).toBe(PNG_URI);
    });
});
