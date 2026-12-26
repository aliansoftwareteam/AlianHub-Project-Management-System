/* Agent versions of Image Tools. Each tool needs a matching action in Modules/Agents/registry/imageApp.js and a scope here. */
const ops = require('../../Plugins/helpers/toolApps/image');
const { bufferFrom } = require('./input');

const VIS = { visibility: 'none', visibilityReason: 'Works only on the image bytes the caller sends, never on workspace data.' };

const IMAGE = { type: 'string', description: 'The image as base64 or a data URL. PNG, JPEG, WebP, GIF, AVIF or TIFF, up to 20 MB and 50 megapixels.' };
const FORMAT = { type: 'string', enum: ops.OUTPUT_FORMATS, description: 'Output format. Defaults to the input format (PNG for formats that cannot be written).' };
const QUALITY = { type: 'integer', minimum: 1, maximum: 100, description: 'Quality for JPEG, WebP and AVIF, 1–100.' };
const BACKGROUND = { type: 'string', description: 'Hex colour such as #ffffff for areas without pixels, or for transparency in JPEG.' };
const RETURNS = 'Returns { content (base64), mime, format, width, height, bytes }.';

const imageOf = (args) => bufferFrom(args.content, { label: 'image' });
const tool = (name, description, properties, required, run) => ({
    name,
    action: name,
    description,
    input: { type: 'object', properties: { content: IMAGE, ...properties }, required: ['content', ...required] },
    ...VIS,
    run: (_ctx, args = {}) => run(args),
});

const TOOLS = [
    tool('image.info', 'Reads an image\'s format, size, orientation, colour space and whether it carries camera data or a location, with the camera fields and coordinates when present. Changes nothing.', {}, [], (args) => ops.info(imageOf(args))),
    tool('image.resize', `Resizes an image by width, height or percent. fit "inside" (default) keeps the shape within the box, "cover" fills and trims, "contain" pads, "fill" stretches. ${RETURNS}`, {
        width: { type: 'integer', minimum: 1, maximum: ops.LIMITS.maxSide, description: 'Target width in pixels.' },
        height: { type: 'integer', minimum: 1, maximum: ops.LIMITS.maxSide, description: 'Target height in pixels.' },
        percent: { type: 'number', minimum: 1, maximum: 1000, description: 'Scale both sides by this percent instead of giving a size.' },
        fit: { type: 'string', enum: ['inside', 'cover', 'contain', 'fill'] },
        format: FORMAT,
        quality: QUALITY,
        background: BACKGROUND,
    }, [], (args) => ops.resize(imageOf(args), args)),
    tool('image.convert', `Converts an image to PNG, JPEG, WebP or AVIF. Transparency becomes the background colour in JPEG. ${RETURNS}`, {
        format: { ...FORMAT, description: 'Format to convert to.' },
        quality: QUALITY,
        background: BACKGROUND,
    }, ['format'], (args) => ops.convert(imageOf(args), args)),
    tool('image.compress', `Makes an image smaller by lowering its quality and optionally its width. PNG is reduced to a palette. ${RETURNS} Also returns originalBytes and savedPercent.`, {
        quality: { ...QUALITY, description: 'Quality 1–100, default 75.' },
        format: FORMAT,
        maxWidth: { type: 'integer', minimum: 1, maximum: ops.LIMITS.maxSide, description: 'Shrink to this width when the image is wider.' },
    }, [], (args) => ops.compress(imageOf(args), args)),
    tool('image.rotate', `Rotates an image by any angle (clockwise) and flips it. Angles that are not a multiple of 90 widen the canvas, filled with the background. ${RETURNS}`, {
        angle: { type: 'number', minimum: -360, maximum: 360, description: 'Degrees clockwise.' },
        flip: { type: 'boolean', description: 'Mirror top to bottom.' },
        flop: { type: 'boolean', description: 'Mirror left to right.' },
        format: FORMAT,
        background: BACKGROUND,
    }, [], (args) => ops.rotate(imageOf(args), args)),
    tool('image.crop', `Cuts out a rectangle of an image. Coordinates are pixels of the image as it is displayed (after its orientation is applied). ${RETURNS}`, {
        left: { type: 'integer', minimum: 0, description: 'Left edge in pixels.' },
        top: { type: 'integer', minimum: 0, description: 'Top edge in pixels.' },
        width: { type: 'integer', minimum: 1, description: 'Width in pixels; defaults to the rest of the image.' },
        height: { type: 'integer', minimum: 1, description: 'Height in pixels; defaults to the rest of the image.' },
        format: FORMAT,
    }, ['left', 'top'], (args) => ops.crop(imageOf(args), args)),
    tool('image.strip_metadata', `Removes camera data, location, editing data and comments. JPEG, PNG and WebP keep their exact pixels; other formats, or photos that rely on an orientation tag, are saved again upright. ${RETURNS} Also returns removed and reencoded.`, {}, [], (args) => ops.stripMetadata(imageOf(args))),
    tool('image.watermark', `Places watermark text, or a logo image, on an image at a position or repeated across it. ${RETURNS}`, {
        text: { type: 'string', maxLength: 200, description: 'Watermark text. Give text or logo.' },
        logo: { type: 'string', description: 'A logo image as base64 or a data URL, used instead of text.' },
        position: { type: 'string', enum: ops.POSITIONS, description: 'Where to place it; "tile" repeats it. Default bottom-right.' },
        opacity: { type: 'number', minimum: 0, maximum: 1, description: 'Default 0.5.' },
        fontSize: { type: 'number', minimum: 1, maximum: 30, description: 'Text height as a percent of the image width. Default 5.' },
        color: { type: 'string', description: 'Text colour as hex. Default #ffffff.' },
        rotation: { type: 'number', minimum: -90, maximum: 90, description: 'Degrees. Default 0, or -30 when tiled.' },
        margin: { type: 'number', minimum: 0, maximum: 20, description: 'Distance from the edge as a percent of the width. Default 3.' },
        logoScale: { type: 'number', minimum: 1, maximum: 100, description: 'Logo width as a percent of the image width. Default 20.' },
        format: FORMAT,
    }, [], (args) => ops.watermark(imageOf(args), args, args.logo ? bufferFrom(args.logo, { label: 'logo', maxBytes: 5 * 1024 * 1024 }) : null)),
];

const SCOPES = Object.fromEntries(TOOLS.map((entry) => [entry.name, 'docs:read']));

module.exports = { PLUGIN: 'alianhub-image-tools', NAME: 'Image Tools', CONFIG_KEY: 'MCP_TOOLS_IMAGE', TOOLS, SCOPES };
