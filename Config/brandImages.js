const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const sharp = require('sharp');
const { isObjectStorage, resolveS3Config } = require('../common-storage/s3Config');
const { PUBLIC_OWNER } = require('../common-storage/s3Layout');
const objectStore = require('../common-storage/s3Store');

/* Beside the uploads, because public/images is part of the app and an upgrade replaces it. */
const BRAND_DIR = path.join(__dirname, '..', 'storage', 'BRANDING');

const LOGO = 'logo.png';
const ICON = 'icon-512.png';
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };
const WHITE = '#ffffff';

const contained = (source, width, height, background = CLEAR) => sharp(source).resize(width, height, { fit: 'contain', background });
const onWhite = async (source, width, height, share) => {
    const inner = await contained(source, Math.round(width * share), Math.round(height * share)).png().toBuffer();
    return sharp({ create: { width, height, channels: 3, background: WHITE } }).composite([{ input: inner }]).png().toBuffer();
};

/* Larger than any size below. A big picture is unpacked once, not once for each of them. */
const read = (source) => sharp(source).rotate().resize(1500, 1500, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();

/* The files each picture stands in for. A phone cuts a maskable icon to its own shape and only promises to keep the
 * middle 80%, and iOS paints a see-through touch icon black. */
const RENDITIONS = {
    logo: {
        [LOGO]: (source) => sharp(source).resize(1500, 600, { fit: 'inside', withoutEnlargement: true }).png().toBuffer(),
        'og-image.png': (source) => onWhite(source, 1200, 630, 0.6),
    },
    icon: {
        [ICON]: (source) => contained(source, 512, 512).png().toBuffer(),
        'icon-192.png': (source) => contained(source, 192, 192).png().toBuffer(),
        'icon-maskable-512.png': (source) => onWhite(source, 512, 512, 0.7),
        'icon-maskable-192.png': (source) => onWhite(source, 192, 192, 0.7),
        'apple-touch-icon.png': (source) => onWhite(source, 180, 180, 0.8),
    },
};
const SLOTS = Object.keys(RENDITIONS);
const MAIN_FILE = { logo: LOGO, icon: ICON };

/* Every size is made before one is written, so a picture that cannot be drawn leaves the old set whole. */
const draw = (slot, picture) => Promise.all(Object.entries(RENDITIONS[slot]).map(async ([name, make]) => [name, await make(picture)]));

const bytesOf = async (body) => {
    const parts = [];
    for await (const part of body) parts.push(Buffer.from(part));
    return Buffer.concat(parts);
};

/* No one else can write these keys: a person's upload to the public area is a bare name that starts with their id. */
const inBucket = (store) => {
    const key = (name) => `branding/${name}`;
    return {
        put: (name, bytes) => store.put(PUBLIC_OWNER, key(name), bytes, { contentType: 'image/png', replace: true }),
        remove: (name) => store.remove(PUBLIC_OWNER, key(name)),
        get: async (name) => {
            try {
                return await bytesOf((await store.get(PUBLIC_OWNER, key(name))).Body);
            } catch (error) {
                if (objectStore.isMissing(error)) return null;
                throw error;
            }
        },
    };
};

const chosenBucket = () => {
    const { bucket, profileBucket } = resolveS3Config();
    return isObjectStorage() && (bucket || profileBucket) ? inBucket(objectStore) : null;
};

/* The app serves the pictures from `root`. Where uploads live in a bucket that folder may not outlast the server, so
 * the bucket holds a copy, and is written first: a change that fails there has changed nothing. */
const inFolder = (root, bucketOf = () => null) => {
    let last = Promise.resolve();
    /* One change at a time: a reset during an upload would leave half a set. */
    const inTurn = (work) => {
        const done = last.then(work);
        last = done.catch(() => {});
        return done;
    };

    const find = (name) => {
        const file = path.join(root, name);
        return fs.existsSync(file) ? file : '';
    };

    const write = async (files) => {
        await fs.promises.mkdir(root, { recursive: true });
        for (const [name, bytes] of files) {
            const part = path.join(root, `.${name}.${randomBytes(4).toString('hex')}`);
            await fs.promises.writeFile(part, bytes);
            await fs.promises.rename(part, path.join(root, name));
        }
    };

    const onDisk = (name) => (find(name) ? fs.readFileSync(find(name)) : null);

    const send = async (bucket, files) => {
        const sent = await Promise.allSettled(files.map(([name, bytes]) => bucket.put(name, bytes)));
        const failed = sent.find(({ status }) => status === 'rejected');
        if (!failed) return;
        await Promise.allSettled(files.map(([name]) => (find(name) ? bucket.put(name, onDisk(name)) : bucket.remove(name))));
        throw failed.reason;
    };

    const save = (files) => inTurn(async () => {
        const bucket = bucketOf();
        if (bucket) await send(bucket, files);
        await write(files);
    });

    const remove = (slot) => inTurn(async () => {
        const names = Object.keys(RENDITIONS[slot]);
        const bucket = bucketOf();
        if (bucket) await Promise.all(names.map((name) => bucket.remove(name)));
        await Promise.all(names.map((name) => fs.promises.rm(path.join(root, name), { force: true })));
    });

    /* For start-up. A picture only the folder has was uploaded before the bucket kept them, so it goes up. */
    const syncWithBucket = () => inTurn(async () => {
        const bucket = bucketOf();
        if (!bucket) return;
        for (const slot of SLOTS) {
            const names = Object.keys(RENDITIONS[slot]);
            if (await bucket.get(MAIN_FILE[slot])) {
                const kept = await Promise.all(names.map(async (name) => [name, await bucket.get(name)]));
                await write(kept.filter(([name, bytes]) => bytes && !onDisk(name)?.equals(bytes)));
            } else if (find(MAIN_FILE[slot])) {
                await send(bucket, names.filter(find).map((name) => [name, onDisk(name)]));
            }
        }
    });

    const uploadedAt = (slot) => {
        const file = find(MAIN_FILE[slot]);
        return file ? fs.statSync(file).mtime.toISOString() : null;
    };

    return { find, save, remove, syncWithBucket, describe: () => Object.fromEntries(SLOTS.map((slot) => [slot, { uploadedAt: uploadedAt(slot) }])) };
};

module.exports = { ...inFolder(BRAND_DIR, chosenBucket), inFolder, inBucket, read, draw, SLOTS, LOGO, ICON };
