/* The instance's logo and icon where uploads live in a bucket: the folder they are served from can be empty after a
 * move or a restore, and no backup holds it. */
const fs = require('fs');
const os = require('os');
const path = require('path');

jest.mock('../Config/loggerConfig', () => ({ error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() }));

const sharp = require('sharp');
const { createFakeS3 } = require('./fixtures/fakeS3');
const { resolveS3Config } = require('../common-storage/s3Config');
const { layoutOf } = require('../common-storage/s3Layout');
const { storeOf } = require('../common-storage/s3Store');
const brandImages = require('../Config/brandImages');

const BUCKET = 'files';
const LOGO_KEYS = ['logo.png', 'og-image.png'].map((name) => `in/public/branding/${name}`);
const layout = layoutOf(resolveS3Config({ STORAGE_TYPE: 's3', S3_BUCKET: BUCKET, S3_PREFIX: 'in/', S3_REGION: 'eu', S3_ACCESS_KEY: 'a', S3_SECRET_KEY: 'b' }));
const drawn = async (slot, background) => brandImages.draw(slot, await sharp({ create: { width: 300, height: 120, channels: 3, background } }).png().toBuffer());

let s3;
let folders;
let refuse;
beforeEach(() => {
    s3 = createFakeS3();
    s3.store(BUCKET, 'in/other', 'x');
    folders = [];
    refuse = () => false;
});
afterEach(() => folders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));

const server = (folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-brand-bucket-'))) => {
    folders.push(folder);
    const client = { send: async (command) => {
        if (refuse(command)) throw new Error('bucket is down');
        return s3.send(command);
    } };
    return { folder, ...brandImages.inFolder(folder, () => brandImages.inBucket(storeOf({ client: () => client, layout: () => layout, counter: null }))) };
};
const bytesIn = (one, name) => fs.readFileSync(path.join(one.folder, name));
const inBucket = (key) => s3.buckets.get(BUCKET).get(key)?.body;
const brandKeys = () => s3.keys(BUCKET).filter((key) => key.includes('/branding/'));

describe('a logo on an instance that keeps its files in a bucket', () => {
    it('is in the bucket too, and a server with an empty folder shows it after a start', async () => {
        await server().save(await drawn('logo', '#c81414'));
        expect(brandKeys()).toEqual(LOGO_KEYS);

        const moved = server();
        expect(moved.find('logo.png')).toBe('');
        await moved.syncWithBucket();

        expect(bytesIn(moved, 'logo.png').equals(inBucket(LOGO_KEYS[0]))).toBe(true);
        expect(moved.find('og-image.png')).not.toBe('');
        expect(moved.describe()).toEqual({ logo: { uploadedAt: expect.any(String) }, icon: { uploadedAt: null } });
    });

    it('goes up at the next start when it was uploaded before the bucket kept one', async () => {
        const old = server();
        await brandImages.inFolder(old.folder).save(await drawn('logo', '#c81414'));
        expect(brandKeys()).toEqual([]);

        await old.syncWithBucket();

        expect(brandKeys()).toEqual(LOGO_KEYS);
        expect(inBucket(LOGO_KEYS[0]).equals(bytesIn(old, 'logo.png'))).toBe(true);
    });

    it('gives way to a newer one in the bucket, and a start that changes nothing writes nothing', async () => {
        const first = server();
        await first.save(await drawn('logo', '#c81414'));
        await server().save(await drawn('logo', '#1414c8'));

        await first.syncWithBucket();
        expect(bytesIn(first, 'logo.png').equals(inBucket(LOGO_KEYS[0]))).toBe(true);

        const { uploadedAt } = first.describe().logo;
        await new Promise((resolve) => setTimeout(resolve, 15));
        await first.syncWithBucket();
        expect(first.describe().logo.uploadedAt).toBe(uploadedAt);
    });

    it('leaves the bucket when it is set back to the default, and does not return', async () => {
        const one = server();
        await one.save(await drawn('logo', '#c81414'));
        await one.save(await drawn('icon', '#c81414'));

        await one.remove('logo');
        await one.syncWithBucket();

        expect(one.find('logo.png')).toBe('');
        expect(brandKeys()).toHaveLength(5);
    });

    it('stays as it was, here and in the bucket, when the bucket refuses part of a new one', async () => {
        const one = server();
        await one.save(await drawn('logo', '#c81414'));
        const before = LOGO_KEYS.map(inBucket);

        let puts = 0;
        refuse = (command) => command.constructor.name === 'PutObjectCommand' && (puts += 1) === 2;
        await expect(one.save(await drawn('logo', '#1414c8'))).rejects.toThrow('bucket is down');

        expect(bytesIn(one, 'logo.png').equals(before[0])).toBe(true);
        expect(LOGO_KEYS.map((key, index) => inBucket(key).equals(before[index]))).toEqual([true, true]);
    });

    it('is still served from the folder when the bucket cannot be read at a start', async () => {
        const one = server();
        await one.save(await drawn('logo', '#c81414'));
        refuse = () => true;
        await expect(one.syncWithBucket()).rejects.toThrow('bucket is down');
        expect(one.find('logo.png')).not.toBe('');
    });
});

describe('without a bucket', () => {
    const KEYS = ['STORAGE_TYPE', 'S3_BUCKET', 'USERPROFILEBUCKET'];
    const before = KEYS.map((key) => process.env[key]);
    afterEach(() => KEYS.forEach((key, index) => { if (before[index] === undefined) delete process.env[key]; else process.env[key] = before[index]; }));

    it.each([['uploads are kept on the server', 'server'], ['storage is not set up yet', 's3']])('a start asks for none when %s', async (_when, type) => {
        KEYS.forEach((key) => { delete process.env[key]; });
        process.env.STORAGE_TYPE = type;
        await expect(brandImages.syncWithBucket()).resolves.toBeUndefined();
    });
});
