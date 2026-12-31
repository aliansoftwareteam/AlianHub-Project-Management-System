import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const destroy = vi.fn();
const doc = { numPages: 2, loadingTask: { destroy } };
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn(() => ({ promise: Promise.resolve(doc) })) }));

describe('PDF Tools loader', () => {
    it('resolves to the opened document, not to the loading task', async () => {
        const { openPdf } = await import('@/views/Marketplace/PdfTools/pdfjs');
        await expect(openPdf({ data: new Uint8Array([1]) })).resolves.toBe(doc);
    });

    it('closes a document through the task that opened it', async () => {
        const { closePdf } = await import('@/views/Marketplace/PdfTools/pdfjs');
        closePdf(doc);
        expect(destroy).toHaveBeenCalledTimes(1);
        expect(() => closePdf(null)).not.toThrow();
    });

    it('is never read for a .promise or destroyed directly, neither of which pdf.js 6 offers', () => {
        const dir = resolve(__dirname, '../src/views/Marketplace/PdfTools/tools');
        const offenders = readdirSync(dir).filter((f) => /openPdf\([^)]*\)\)?\.promise|\b(pdf|pdfDoc)\.destroy\(/.test(readFileSync(join(dir, f), 'utf8')));
        expect(offenders).toEqual([]);
    });
});
