jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/config', () => ({ myCache: { get: jest.fn(), set: jest.fn(), del: jest.fn() } }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn() }));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn() }));

const sharp = require('sharp');
const { MongoDbCrudOpration } = require('../utils/mongo-handler/mongoQueries');
const toolApps = require('../Modules/Mcp/toolApps');
const imageApp = require('../Modules/Mcp/toolApps/image');
const { scopeForTool } = require('../Modules/Mcp/scopes');
const registry = require('../Modules/Agents/registry');
const { stripLossless } = require('../Modules/Plugins/helpers/toolApps/image/strip');
const { readExif } = require('../Modules/Plugins/helpers/toolApps/image/exif');

const C = '6f0000000000000000000c01';
const ctx = { companyId: C };
const NAMES = ['image.info', 'image.resize', 'image.convert', 'image.compress', 'image.rotate', 'image.crop', 'image.strip_metadata', 'image.watermark'];
const ACTIVE = { pluginId: 'alianhub-image-tools', status: 'active', config: {} };

const tool = (name) => toolApps.TOOLS.find((entry) => entry.name === name);
const run = (name, args) => tool(name).run(ctx, args);
const decode = (out) => Buffer.from(out.content, 'base64');

let png;
let photo;

beforeAll(async () => {
    png = (await sharp({ create: { width: 120, height: 80, channels: 4, background: { r: 200, g: 40, b: 40, alpha: 1 } } }).png().toBuffer()).toString('base64');
    photo = await sharp({ create: { width: 120, height: 80, channels: 3, background: { r: 30, g: 120, b: 200 } } })
        .jpeg()
        .withExif({ IFD0: { Make: 'Acme', Model: 'Field 2', Copyright: 'Someone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '0/1 7/1 30/1' } })
        .toBuffer();
});

beforeEach(() => {
    jest.clearAllMocks();
    MongoDbCrudOpration.mockResolvedValue(ACTIVE);
});

describe('image agent tools are registered', () => {
    it('offers all eight, each with a read scope, a registry action and a reason to skip the visibility filter', () => {
        expect(imageApp.TOOLS.map((entry) => entry.name)).toEqual(NAMES);
        NAMES.forEach((name) => {
            expect(tool(name)).toBeTruthy();
            expect(scopeForTool(name)).toBe('docs:read');
            expect(registry.has(name)).toBe(true);
            expect(registry.get(name)).toMatchObject({ write: false, permission: 'task.task_attachments' });
            expect(tool(name)).toMatchObject({ visibility: 'none', input: expect.objectContaining({ required: expect.arrayContaining(['content']) }) });
        });
    });
});

describe('the gate', () => {
    it('refuses every image tool while the app is not installed or not active', async () => {
        for (const name of NAMES) {
            MongoDbCrudOpration.mockResolvedValueOnce(null);
            await expect(run(name, { content: png })).rejects.toMatchObject({ code: -32004, message: expect.stringMatching(/Image Tools is not installed/) });
        }
        MongoDbCrudOpration.mockResolvedValueOnce({ ...ACTIVE, status: 'inactive' });
        await expect(run('image.info', { content: png })).rejects.toMatchObject({ code: -32004 });
    });

    it('refuses when an admin turned agent access off', async () => {
        MongoDbCrudOpration.mockResolvedValueOnce({ ...ACTIVE, config: { MCP_TOOLS_IMAGE: false } });
        await expect(run('image.resize', { content: png, width: 10 })).rejects.toMatchObject({ code: -32004, message: expect.stringMatching(/turned off for agents/) });
    });

    it('is not offered while the server flag is off', () => {
        const before = process.env.MCP_TOOLS_IMAGE;
        try {
            process.env.MCP_TOOLS_IMAGE = 'off';
            expect(toolApps.offered().map((entry) => entry.name)).not.toContain('image.info');
            delete process.env.MCP_TOOLS_IMAGE;
            expect(toolApps.offered().map((entry) => entry.name)).toEqual(expect.arrayContaining(NAMES));
        } finally {
            if (before === undefined) delete process.env.MCP_TOOLS_IMAGE; else process.env.MCP_TOOLS_IMAGE = before;
        }
    });
});

describe('happy paths', () => {
    it('reads size, camera fields and location', async () => {
        const info = await run('image.info', { content: `data:image/jpeg;base64,${photo.toString('base64')}` });
        expect(info).toMatchObject({ format: 'jpeg', mime: 'image/jpeg', width: 120, height: 80, has: { exif: true, gps: true } });
        expect(info.camera).toMatchObject({ make: 'Acme', model: 'Field 2', copyright: 'Someone' });
        expect(info.gps.latitude).toBeCloseTo(51.5, 4);
        expect(info.gps.longitude).toBeCloseTo(-0.125, 4);
    });

    it('resizes by width, by percent, and to a filled box', async () => {
        expect(await run('image.resize', { content: png, width: 60 })).toMatchObject({ width: 60, height: 40, format: 'png', mime: 'image/png' });
        expect(await run('image.resize', { content: png, percent: 25 })).toMatchObject({ width: 30, height: 20 });
        const filled = await run('image.resize', { content: png, width: 50, height: 50, fit: 'cover', format: 'jpeg' });
        expect(filled).toMatchObject({ width: 50, height: 50, format: 'jpeg' });
        expect((await sharp(decode(filled)).metadata()).format).toBe('jpeg');
    });

    it('converts between formats and fills transparency for JPEG', async () => {
        const jpeg = await run('image.convert', { content: png, format: 'jpg', quality: 80 });
        expect(jpeg).toMatchObject({ format: 'jpeg', mime: 'image/jpeg' });
        expect((await sharp(decode(jpeg)).metadata()).hasAlpha).toBe(false);
        expect(await run('image.convert', { content: png, format: 'image/webp' })).toMatchObject({ format: 'webp' });
    });

    it('compresses and reports the saving', async () => {
        const out = await run('image.compress', { content: photo.toString('base64'), quality: 30, maxWidth: 60 });
        expect(out).toMatchObject({ format: 'jpeg', width: 60, originalBytes: photo.length });
        expect(typeof out.savedPercent).toBe('number');
    });

    it('rotates by 90 and by a free angle, and flips', async () => {
        expect(await run('image.rotate', { content: png, angle: 90 })).toMatchObject({ width: 80, height: 120 });
        const free = await run('image.rotate', { content: png, angle: 30, flop: true });
        expect(free.width).toBeGreaterThan(120);
        expect(free.height).toBeGreaterThan(80);
    });

    it('crops a rectangle', async () => {
        expect(await run('image.crop', { content: png, left: 10, top: 5, width: 40, height: 30 })).toMatchObject({ width: 40, height: 30 });
        expect(await run('image.crop', { content: png, left: 100, top: 70 })).toMatchObject({ width: 20, height: 10 });
    });

    it('strips camera data and location without re-encoding the JPEG', async () => {
        const out = await run('image.strip_metadata', { content: photo.toString('base64') });
        expect(out).toMatchObject({ format: 'jpeg', reencoded: false, removed: ['exif'] });
        expect(out.bytes).toBeLessThan(photo.length);
        const after = await run('image.info', { content: out.content });
        expect(after.has).toMatchObject({ exif: false, gps: false });
        expect(after.camera).toBeNull();
    });

    it('redraws a photo upright when it relies on its orientation tag', async () => {
        const turned = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#808080' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
        const out = await run('image.strip_metadata', { content: turned.toString('base64') });
        expect(out).toMatchObject({ reencoded: true, width: 80, height: 120 });
        expect((await sharp(decode(out)).metadata()).orientation).toBeUndefined();
    });

    it('watermarks with text at a corner and tiled, and with a logo', async () => {
        const plain = await sharp(Buffer.from(png, 'base64')).stats();
        const marked = await run('image.watermark', { content: png, text: 'Draft <1> & "2"', position: 'center', opacity: 1, fontSize: 20, color: '#000000' });
        expect(marked).toMatchObject({ width: 120, height: 80, format: 'png' });
        const stats = await sharp(decode(marked)).stats();
        expect(stats.channels[0].min).toBeLessThan(plain.channels[0].min);
        expect(await run('image.watermark', { content: png, text: 'Tile', position: 'tile' })).toMatchObject({ width: 120 });
        const logo = (await sharp({ create: { width: 10, height: 10, channels: 3, background: '#0000ff' } }).png().toBuffer()).toString('base64');
        const withLogo = await run('image.watermark', { content: png, logo, position: 'top-left', opacity: 1, margin: 0 });
        const { data } = await sharp(decode(withLogo)).raw().toBuffer({ resolveWithObject: true });
        expect([data[0], data[1], data[2]]).toEqual([0, 0, 255]);
    });
});

describe('bad input', () => {
    it('refuses missing, empty and oversized content', async () => {
        await expect(run('image.info', {})).rejects.toThrow(/No image provided/);
        await expect(run('image.info', { content: '' })).rejects.toThrow(/No image provided/);
        await expect(run('image.info', { content: Buffer.alloc(21 * 1024 * 1024).toString('base64') })).rejects.toThrow(/over the 20 MB limit/);
    });

    it('refuses what is not an image, and SVG documents', async () => {
        await expect(run('image.info', { content: Buffer.from('just some text, not pixels').toString('base64') })).rejects.toThrow(/not an image/);
        const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>').toString('base64');
        await expect(run('image.resize', { content: svg, width: 5 })).rejects.toThrow(/SVG files are not accepted/);
    });

    it('caps the size of what it makes', async () => {
        await expect(run('image.resize', { content: png, width: 20000 })).rejects.toThrow(/width must be a number from 1 to 16384/);
        await expect(run('image.resize', { content: png, width: 16000, height: 16000, fit: 'fill' })).rejects.toThrow(/over the limit/);
        await expect(run('image.resize', { content: png, percent: 1000, fit: 'inside' })).resolves.toMatchObject({ width: 1200 });
        await expect(run('image.resize', { content: png })).rejects.toThrow(/Give a width, a height or a percent/);
    });

    it('checks formats, colours, positions and the crop box', async () => {
        await expect(run('image.convert', { content: png })).rejects.toThrow(/Give a format/);
        await expect(run('image.convert', { content: png, format: 'bmp' })).rejects.toThrow(/Format must be one of/);
        await expect(run('image.resize', { content: png, width: 10, fit: 'squash' })).rejects.toThrow(/fit must be/);
        await expect(run('image.watermark', { content: png })).rejects.toThrow(/Give watermark text or a logo/);
        await expect(run('image.watermark', { content: png, text: 'x', color: 'red' })).rejects.toThrow(/hex/);
        await expect(run('image.watermark', { content: png, text: 'x', position: 'middle' })).rejects.toThrow(/position must be one of/);
        await expect(run('image.crop', { content: png, left: 200, top: 0 })).rejects.toThrow(/left must be a number from 0 to 119/);
        await expect(run('image.crop', { content: png, left: 100, top: 0, width: 50 })).rejects.toThrow(/width must be a number from 1 to 20/);
        await expect(run('image.compress', { content: png, quality: 0 })).rejects.toThrow(/quality must be a number from 1 to 100/);
    });
});

describe('server helpers', () => {
    it('strips PNG text chunks and WebP metadata chunks losslessly', async () => {
        const base = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#ff0000' } }).png().toBuffer();
        const text = Buffer.from('tEXtComment\0hello');
        const chunk = Buffer.alloc(12 + text.length - 4);
        chunk.writeUInt32BE(text.length - 4, 0);
        text.copy(chunk, 4);
        const withText = Buffer.concat([base.subarray(0, 33), chunk, base.subarray(33)]);
        const stripped = stripLossless(withText, 'png');
        expect(stripped.removed).toEqual(['text']);
        expect(stripped.data.equals(base)).toBe(true);

        const webp = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#00ff00' } }).webp().withExif({ IFD0: { Make: 'Acme' } }).toBuffer();
        const cleanWebp = stripLossless(webp, 'webp');
        expect(cleanWebp.removed).toContain('exif');
        expect((await sharp(cleanWebp.data).metadata()).exif).toBeUndefined();
        expect(stripLossless(Buffer.from('nope'), 'jpeg')).toBeNull();
        expect(stripLossless(webp, 'gif')).toBeNull();
    });

    it('reads nothing from a missing or broken EXIF block', () => {
        expect(readExif(undefined)).toBeNull();
        expect(readExif(Buffer.from('Exif\0\0XX'))).toBeNull();
        expect(readExif(Buffer.from('Exif\0\0II*\0\xff\xff\xff\x7f', 'latin1'))).toMatchObject({ gps: null });
    });
});
