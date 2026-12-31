const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const sharp = require('sharp');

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
const shrunk = (source) => sharp(source).rotate().resize(1500, 1500, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();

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
const draw = async (slot, source) => {
    const picture = await shrunk(source);
    return Promise.all(Object.entries(RENDITIONS[slot]).map(async ([name, make]) => [name, await make(picture)]));
};

const inFolder = (root) => {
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

    const save = (files) => inTurn(async () => {
        await fs.promises.mkdir(root, { recursive: true });
        for (const [name, bytes] of files) {
            const part = path.join(root, `.${name}.${randomBytes(4).toString('hex')}`);
            await fs.promises.writeFile(part, bytes);
            await fs.promises.rename(part, path.join(root, name));
        }
    });

    const remove = (slot) => inTurn(() => Promise.all(Object.keys(RENDITIONS[slot]).map((name) => fs.promises.rm(path.join(root, name), { force: true }))));

    const uploadedAt = (slot) => {
        const file = find(MAIN_FILE[slot]);
        return file ? fs.statSync(file).mtime.toISOString() : null;
    };

    return { find, save, remove, describe: () => Object.fromEntries(SLOTS.map((slot) => [slot, { uploadedAt: uploadedAt(slot) }])) };
};

module.exports = { ...inFolder(BRAND_DIR), inFolder, draw, SLOTS, LOGO, ICON };
