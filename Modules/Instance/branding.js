const multer = require('../../utils/contextMulter');
const logger = require('../../Config/loggerConfig');
const brandImages = require('../../Config/brandImages');
const { guardBuffer } = require('../../utils/imageGuard');

const MAX_BYTES = 5 * 1024 * 1024;
/* No SVG: opened on the app's own address it is a document that can hold script. */
const FORMATS = ['png', 'jpeg', 'webp'];

const NOT_A_PICTURE = 'Choose a PNG, JPG or WebP picture.';
const TOO_LARGE = 'That picture is too large. It can be at most 5 MB.';
const TOO_MANY_PIXELS = 'That picture is too large. Make it less wide or high and try again.';

const fail = (res, code, statusText) => res.status(code).send({ status: false, statusText });
const ok = (res, statusText) => res.send({ status: true, statusText, data: brandImages.describe() });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, parts: 2 } }).single('file');
const received = (req, res) => new Promise((resolve, reject) => upload(req, res, (error) => (error ? reject(error) : resolve(req.file && req.file.buffer))));

/* The bytes decide, not the name or the type the browser sent. */
const refusalFor = async (source) => {
    try {
        const { format } = await guardBuffer(source);
        return FORMATS.includes(format) ? null : [400, NOT_A_PICTURE];
    } catch (error) {
        return error.statusCode === 413 ? [413, TOO_MANY_PIXELS] : [400, NOT_A_PICTURE];
    }
};

const withSlot = (handler) => async (req, res) => {
    const { slot } = req.params;
    if (!brandImages.SLOTS.includes(slot)) return fail(res, 404, 'There is no such picture.');
    try {
        return await handler(req, res, slot);
    } catch (error) {
        logger.error(`instance ${slot} change failed: ${error.message}`);
        return fail(res, 500, 'The picture could not be changed.');
    }
};

exports.read = (req, res) => ok(res, 'Branding.');

exports.replace = withSlot(async (req, res, slot) => {
    let source;
    try {
        source = await received(req, res);
    } catch (error) {
        return error.code === 'LIMIT_FILE_SIZE' ? fail(res, 413, TOO_LARGE) : fail(res, 400, NOT_A_PICTURE);
    }
    if (!source) return fail(res, 400, NOT_A_PICTURE);
    const refusal = await refusalFor(source);
    if (refusal) return fail(res, ...refusal);
    let picture;
    try {
        picture = await brandImages.read(source);
    } catch (error) {
        logger.warn(`instance ${slot} could not be read: ${error.message}`);
        return fail(res, 400, NOT_A_PICTURE);
    }
    await brandImages.save(await brandImages.draw(slot, picture));
    return ok(res, 'Saved.');
});

exports.reset = withSlot(async (req, res, slot) => {
    await brandImages.remove(slot);
    return ok(res, 'Back to the default.');
});
