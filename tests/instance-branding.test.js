const fs = require('fs');
const os = require('os');
const path = require('path');

const mockDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-branding-'));
jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));
jest.mock('../event/socketEventEmitter', () => ({ emit: jest.fn(), on: jest.fn() }));
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: jest.fn() }));
jest.mock('../Config/brandImages', () => {
    const actual = jest.requireActual('../Config/brandImages');
    return { ...actual, ...actual.inFolder(mockDir) };
});
jest.mock('../Modules/Instance/guard', () => ({
    requireInstanceAdmin: (req, res, next) => (req.headers['x-owner'] === 'yes' ? next() : res.status(403).send({ status: false, statusText: 'Only the instance owner can do this.' })),
    managedDeny: (req, res, next) => (req.headers['x-hosted'] === 'yes' ? res.status(403).send({ status: false, statusText: 'Not on hosted.' }) : next()),
}));

const express = require('express');
const sharp = require('sharp');
const logger = require('../Config/loggerConfig');
const brandImages = require('../Config/brandImages');
const { getlogo } = require('../Modules/Admin/common/controller');
const { shellPage } = require('../Config/shellPage');

const ROOT = path.join(__dirname, '..');
const RED = { r: 200, g: 20, b: 20 };
const picture = (width, height, format = 'png') => sharp({ create: { width, height, channels: 3, background: RED } }).toFormat(format).toBuffer();
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');

let server;
let origin;
beforeAll(async () => {
    const app = express();
    app.use(shellPage(path.join(ROOT, 'frontend/public/index.html')));
    app.use(express.static(path.join(ROOT, 'frontend/public')));
    app.get('/api/v1/getlogo', getlogo);
    require('../Modules/Instance/routes').init(app);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    origin = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => fs.readdirSync(mockDir).forEach((file) => fs.unlinkSync(path.join(mockDir, file))));
afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => { server.close(resolve); });
    fs.rmSync(mockDir, { recursive: true, force: true });
});

const OWNER = { 'x-owner': 'yes' };
const send = async (slot, bytes, { name = 'brand.png', type = 'image/png', headers = OWNER } = {}) => {
    const form = new FormData();
    if (bytes) form.append('file', new Blob([bytes], { type }), name);
    const res = await fetch(`${origin}/api/v2/instance/branding/${slot}`, { method: 'POST', headers, body: form });
    return { status: res.status, body: await res.json() };
};
const reset = (slot, headers = OWNER) => fetch(`${origin}/api/v2/instance/branding/${slot}`, { method: 'DELETE', headers }).then(async (res) => ({ status: res.status, body: await res.json() }));
const served = async (route) => {
    const res = await fetch(`${origin}${route}`);
    return { status: res.status, type: res.headers.get('content-type'), policy: res.headers.get('content-security-policy'), bytes: Buffer.from(await res.arrayBuffer()) };
};
const shipped = (file) => fs.readFileSync(path.join(ROOT, file));
const sizeOf = async (bytes) => { const { width, height, format } = await sharp(bytes).metadata(); return [width, height, format]; };
const colourAt = async (bytes, left, top) => [...await sharp(bytes).ensureAlpha().extract({ left, top, width: 1, height: 1 }).raw().toBuffer()];

const EMAIL_LOGO = '/api/v1/getlogo?key=logo&type=emailTemplateLogo';
const FAVICON = '/api/v1/getlogo?key=favicon';

describe('an uploaded logo', () => {
    it('is what emails, invoices and link previews show, and leaves the icon alone', async () => {
        const res = await send('logo', await picture(600, 120));
        expect(res).toMatchObject({ status: 200, body: { status: true, data: { logo: { uploadedAt: expect.any(String) }, icon: { uploadedAt: null } } } });

        const logo = await served(EMAIL_LOGO);
        expect(logo).toMatchObject({ status: 200, type: 'image/png', policy: "default-src 'none'; sandbox" });
        expect(await sizeOf(logo.bytes)).toEqual([600, 120, 'png']);
        expect((await served('/api/v1/getlogo?key=logo&type=admin')).bytes).toEqual(logo.bytes);

        const preview = await served('/og-image.png');
        expect(await sizeOf(preview.bytes)).toEqual([1200, 630, 'png']);
        expect(await colourAt(preview.bytes, 5, 5)).toEqual([255, 255, 255, 255]);
        expect(await colourAt(preview.bytes, 600, 315)).toEqual([200, 20, 20, 255]);

        expect((await served(FAVICON)).bytes).toEqual(shipped('public/images/favicon/default.png'));
    });

    it('is made smaller when it is larger than an email needs, and never larger', async () => {
        await send('logo', await picture(4000, 800, 'jpeg'), { name: 'brand.jpg', type: 'image/jpeg' });
        expect(await sizeOf((await served(EMAIL_LOGO)).bytes)).toEqual([1500, 300, 'png']);
    });
});

describe('an uploaded icon', () => {
    it('is the favicon, the desktop tracker logo and every size of the installed app icon', async () => {
        expect((await send('icon', await picture(300, 300, 'webp'), { name: 'brand.webp', type: 'image/webp' })).status).toBe(200);

        for (const route of [FAVICON, '/api/v1/getlogo?key=logo&type=desktop', '/icons/icon-512.png']) {
            expect(await sizeOf((await served(route)).bytes)).toEqual([512, 512, 'png']);
        }
        const manifest = JSON.parse(shipped('frontend/public/manifest.webmanifest'));
        for (const { src, sizes } of [...manifest.icons, { src: '/icons/apple-touch-icon.png', sizes: '180x180' }]) {
            const { bytes } = await served(src);
            expect([src, ...(await sizeOf(bytes)).slice(0, 2)]).toEqual([src, ...sizes.split('x').map(Number)]);
            expect(bytes).not.toEqual(shipped(`frontend/public${src}`));
        }
        expect((await served(EMAIL_LOGO)).bytes).toEqual(shipped('public/images/emailTemplateLogo/default.png'));
    });

    it('keeps a wide picture whole on a clear square, and on white where a clear one would turn black', async () => {
        await send('icon', await picture(400, 100));
        expect(await colourAt((await served('/icons/icon-192.png')).bytes, 96, 5)).toEqual([0, 0, 0, 0]);
        expect(await colourAt((await served('/icons/apple-touch-icon.png')).bytes, 90, 5)).toEqual([255, 255, 255, 255]);
        expect(await colourAt((await served('/icons/icon-maskable-192.png')).bytes, 96, 96)).toEqual([200, 20, 20, 255]);
    });

    it('leaves the stand-in pictures of people alone', async () => {
        await send('icon', await picture(300, 300));
        expect((await served('/api/v1/getlogo?key=defaultuser')).bytes).toEqual(shipped('public/images/default-user-image/default.png'));
    });
});

describe('going back to the default', () => {
    it('serves the shipped pictures again, and does nothing when none was uploaded', async () => {
        await send('icon', await picture(300, 300));
        expect(await reset('icon')).toMatchObject({ status: 200, body: { status: true, data: { icon: { uploadedAt: null } } } });
        expect((await served(FAVICON)).bytes).toEqual(shipped('public/images/favicon/default.png'));
        expect((await served('/icons/icon-512.png')).bytes).toEqual(shipped('frontend/public/icons/icon-512.png'));
        expect(fs.readdirSync(mockDir)).toEqual([]);
        expect((await reset('icon')).status).toBe(200);
    });
});

describe('what is refused', () => {
    it.each([
        ['an SVG', SVG, { name: 'brand.svg', type: 'image/svg+xml' }, 400],
        ['an SVG named as a PNG', SVG, {}, 400],
        ['a file that is not a picture', Buffer.from('hello'), {}, 400],
        ['a file over 5 MB', Buffer.alloc(5 * 1024 * 1024 + 1), {}, 413],
        ['no file at all', null, {}, 400],
    ])('%s', async (_, bytes, options, status) => {
        expect(await send('logo', bytes, options)).toMatchObject({ status, body: { status: false, statusText: expect.stringMatching(/PNG, JPG or WebP|5 MB/) } });
        expect(fs.readdirSync(mockDir)).toEqual([]);
    });

    it('a small file with too many pixels, for that reason', async () => {
        process.env.MAX_IMAGE_PIXELS = '1000';
        const res = await send('logo', await picture(100, 100));
        delete process.env.MAX_IMAGE_PIXELS;
        expect(res).toMatchObject({ status: 413, body: { statusText: expect.stringContaining('less wide or high') } });
    });

    it('a GIF', async () => {
        expect((await send('logo', await picture(20, 20, 'gif'), { name: 'a.gif', type: 'image/gif' })).status).toBe(400);
    });

    it('a picture nobody offered, and anyone but the instance owner', async () => {
        const bytes = await picture(20, 20);
        expect((await send('banner', bytes)).status).toBe(404);
        expect((await reset('..%2Flogo')).status).toBe(404);
        expect((await send('logo', bytes, { headers: {} })).status).toBe(403);
        expect((await reset('logo', {})).status).toBe(403);
        expect(brandImages.describe()).toEqual({ logo: { uploadedAt: null }, icon: { uploadedAt: null } });
    });

    it('any change on a hosted instance, which keeps no folder for the pictures', async () => {
        const headers = { ...OWNER, 'x-hosted': 'yes' };
        expect((await send('logo', await picture(20, 20), { headers })).status).toBe(403);
        expect((await reset('logo', headers)).status).toBe(403);
    });

    it('a picture that cannot be drawn, and the one before it stays', async () => {
        await send('logo', await picture(600, 120));
        const before = (await served(EMAIL_LOGO)).bytes;
        const cut = (await picture(900, 300)).subarray(0, 120);
        expect((await send('logo', cut)).status).toBe(400);
        expect((await served(EMAIL_LOGO)).bytes).toEqual(before);
        expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('could not be read'));
    });

    it('a good picture the server fails to draw, said as its own fault and logged', async () => {
        const resize = jest.spyOn(sharp.prototype, 'resize').mockImplementationOnce(function first() { return this; }).mockImplementationOnce(() => { throw new Error('out of memory'); });
        const res = await send('logo', await picture(600, 120));
        resize.mockRestore();
        expect(res).toMatchObject({ status: 500, body: { statusText: 'The picture could not be changed.' } });
        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('out of memory'));
        expect(fs.readdirSync(mockDir)).toEqual([]);
    });
});

it('makes one change at a time, so a reset during an upload leaves no part of the set behind', async () => {
    const files = await brandImages.draw('icon', await picture(300, 300));
    await Promise.all([brandImages.save(files), brandImages.remove('icon')]);
    expect(fs.readdirSync(mockDir)).toEqual([]);
});

it('is kept with the uploads, which an upgrade leaves in place', () => {
    expect(shipped('Config/brandImages.js').toString()).toContain("path.join(__dirname, '..', 'storage', 'BRANDING')");
});
