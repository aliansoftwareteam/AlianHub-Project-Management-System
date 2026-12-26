const pdfOps = require('../Plugins/helpers/pdfOperations');
const pdfFlag = require('./pdfFlag');
const lifecycle = require('../Plugins/helpers/lifecycle');

const PDF_PLUGIN = 'alianhub-pdf-tools';

const str = (v, max = 500) => String(v === undefined || v === null ? '' : v).slice(0, max);
const MAX_PDF_SIZE = 50 * 1024 * 1024;

function bufferFromArg(input) {
    if (!input) throw new Error('No PDF content provided. Send the file as base64 in the "content" argument.');
    const buf = Buffer.from(input, 'base64');
    if (buf.length > MAX_PDF_SIZE) throw new Error(`PDF too large: ${(buf.length / 1048576).toFixed(1)} MB exceeds the 50 MB limit.`);
    return buf;
}

const VIS = { visibility: 'none', visibilityReason: 'Operates on raw PDF bytes the caller passes in, not project-scoped data.' };

/* An admin who turns agent access off in PDF Tools' settings, or turns the plugin off, keeps agents out of it; a workspace never seeded has it on. */
async function refuseWhenOff(companyId) {
    const plugin = await lifecycle.getPlugin(companyId, PDF_PLUGIN);
    if (plugin && (plugin.status !== 'active' || plugin.config?.MCP_TOOLS_PDF === false)) {
        throw Object.assign(new Error('PDF Tools is turned off for agents in this workspace.'), { code: -32004 });
    }
}

const PDF_TOOLS = [
    {
        name: 'pdf.info',
        action: 'pdf.info',
        description: 'Returns page count, dimensions and metadata of a PDF. Changes nothing.',
        input: { type: 'object', properties: { content: { type: 'string', description: 'Base64-encoded PDF file' } }, required: ['content'] },
        ...VIS,
        run: async (_ctx, args) => pdfOps.getPdfInfo(bufferFromArg(args.content)),
    },
    {
        name: 'pdf.merge',
        action: 'pdf.merge',
        description: 'Merges multiple PDFs into one. Returns the merged PDF as base64.',
        input: { type: 'object', properties: { files: { type: 'array', items: { type: 'string' }, description: 'Array of base64-encoded PDF files' } }, required: ['files'] },
        ...VIS,
        run: async (_ctx, args) => {
            if (!Array.isArray(args.files) || args.files.length < 2) throw new Error('Provide at least two files to merge.');
            const buffers = args.files.map((f) => bufferFromArg(f));
            const result = await pdfOps.mergePdfs(buffers);
            return { result: result.toString('base64'), pages: (await pdfOps.getPdfInfo(result)).pageCount };
        },
    },
    {
        name: 'pdf.split',
        action: 'pdf.split',
        description: 'Splits a PDF by page ranges. Returns an array of base64-encoded PDFs.',
        ...VIS,
        input: {
            type: 'object',
            properties: {
                content: { type: 'string', description: 'Base64-encoded PDF file' },
                ranges: { type: 'array', items: { type: 'string' }, description: 'Page ranges, e.g. ["1-3", "4-6"]' },
            },
            required: ['content', 'ranges'],
        },
        run: async (_ctx, args) => {
            const results = await pdfOps.splitPdf(bufferFromArg(args.content), args.ranges);
            return { parts: results.map((r) => ({ name: r.name, content: r.data.toString('base64') })) };
        },
    },
    {
        name: 'pdf.rotate',
        action: 'pdf.rotate',
        description: 'Rotates pages of a PDF. Returns the modified PDF as base64.',
        ...VIS,
        input: {
            type: 'object',
            properties: {
                content: { type: 'string', description: 'Base64-encoded PDF file' },
                angle: { type: 'integer', description: 'Rotation angle: 90, 180 or 270' },
                pages: { type: 'array', items: { type: 'integer' }, description: 'Pages to rotate (1-indexed). Omit for all.' },
            },
            required: ['content', 'angle'],
        },
        run: async (_ctx, args) => {
            const result = await pdfOps.rotatePages(bufferFromArg(args.content), args.angle, args.pages || []);
            return { result: result.toString('base64') };
        },
    },
    {
        name: 'pdf.watermark',
        action: 'pdf.watermark',
        description: 'Adds a diagonal text watermark to every page of a PDF. Returns the modified PDF as base64.',
        ...VIS,
        input: {
            type: 'object',
            properties: {
                content: { type: 'string', description: 'Base64-encoded PDF file' },
                text: { type: 'string', description: 'Watermark text' },
                opacity: { type: 'number', description: 'Opacity 0–1 (default 0.3)' },
                fontSize: { type: 'integer', description: 'Font size (default 50)' },
            },
            required: ['content', 'text'],
        },
        run: async (_ctx, args) => {
            const result = await pdfOps.addWatermark(bufferFromArg(args.content), str(args.text, 200), {
                opacity: args.opacity, fontSize: args.fontSize,
            });
            return { result: result.toString('base64') };
        },
    },
    {
        name: 'pdf.page_numbers',
        action: 'pdf.page_numbers',
        description: 'Adds page numbers to a PDF. Returns the modified PDF as base64.',
        ...VIS,
        input: {
            type: 'object',
            properties: {
                content: { type: 'string', description: 'Base64-encoded PDF file' },
                format: { type: 'string', description: 'Number format: {n}, {n} / {total}, Page {n}' },
                position: { type: 'string', description: 'Position: bottom-center, bottom-left, bottom-right, top-center' },
            },
            required: ['content'],
        },
        run: async (_ctx, args) => {
            const result = await pdfOps.addPageNumbers(bufferFromArg(args.content), {
                format: args.format, position: args.position,
            });
            return { result: result.toString('base64') };
        },
    },
];

const TOOLS = PDF_TOOLS.map((tool) => ({
    ...tool,
    run: async (ctx, args, vis) => {
        await refuseWhenOff(ctx.companyId);
        return tool.run(ctx, args, vis);
    },
}));

const enabled = pdfFlag.enabled;
const names = () => TOOLS.map((t) => t.name);

module.exports = { TOOLS, enabled, names };
