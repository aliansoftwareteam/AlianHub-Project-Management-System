const { PDFDocument, degrees, rgb, StandardFonts } = require('pdf-lib');

async function mergePdfs(buffers) {
    const merged = await PDFDocument.create();
    for (const buf of buffers) {
        const src = await PDFDocument.load(buf);
        const pages = await merged.copyPages(src, src.getPageIndices());
        pages.forEach((p) => merged.addPage(p));
    }
    return Buffer.from(await merged.save());
}

async function splitPdf(buffer, ranges) {
    const src = await PDFDocument.load(buffer);
    const total = src.getPageCount();
    const results = [];
    for (const range of ranges) {
        const doc = await PDFDocument.create();
        const indices = parseRange(range, total);
        const pages = await doc.copyPages(src, indices);
        pages.forEach((p) => doc.addPage(p));
        results.push({ name: `split_${range}.pdf`, data: Buffer.from(await doc.save()) });
    }
    return results;
}

async function extractPages(buffer, pageNumbers) {
    const src = await PDFDocument.load(buffer);
    const doc = await PDFDocument.create();
    const indices = pageNumbers.map((n) => n - 1).filter((i) => i >= 0 && i < src.getPageCount());
    const pages = await doc.copyPages(src, indices);
    pages.forEach((p) => doc.addPage(p));
    return Buffer.from(await doc.save());
}

async function deletePages(buffer, pageNumbers) {
    const src = await PDFDocument.load(buffer);
    const doc = await PDFDocument.create();
    const toDelete = new Set(pageNumbers.map((n) => n - 1));
    const keep = src.getPageIndices().filter((i) => !toDelete.has(i));
    const pages = await doc.copyPages(src, keep);
    pages.forEach((p) => doc.addPage(p));
    return Buffer.from(await doc.save());
}

async function rotatePages(buffer, angle, pageNumbers) {
    const doc = await PDFDocument.load(buffer);
    const targets = pageNumbers?.length ? pageNumbers.map((n) => n - 1) : doc.getPageIndices();
    for (const i of targets) {
        const page = doc.getPage(i);
        page.setRotation(degrees((page.getRotation().angle + angle) % 360));
    }
    return Buffer.from(await doc.save());
}

async function addWatermark(buffer, text, { opacity = 0.3, fontSize = 50, rotation = -45 } = {}) {
    const doc = await PDFDocument.load(buffer);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (const page of doc.getPages()) {
        const { width, height } = page.getSize();
        const textWidth = font.widthOfTextAtSize(text, fontSize);
        page.drawText(text, {
            x: width / 2 - textWidth / 2, y: height / 2,
            size: fontSize, font, color: rgb(0.5, 0.5, 0.5), opacity, rotate: degrees(rotation),
        });
    }
    return Buffer.from(await doc.save());
}

async function addPageNumbers(buffer, { format = '{n}', position = 'bottom-center', fontSize = 12, startFrom = 1 } = {}) {
    const doc = await PDFDocument.load(buffer);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    const total = pages.length;
    for (let i = 0; i < total; i++) {
        const page = pages[i];
        const num = i + startFrom;
        const label = format.replace('{n}', num).replace('{total}', total);
        const { width } = page.getSize();
        const textWidth = font.widthOfTextAtSize(label, fontSize);
        const pos = getNumberPosition(position, width, textWidth, fontSize);
        page.drawText(label, { x: pos.x, y: pos.y, size: fontSize, font, color: rgb(0.3, 0.3, 0.3) });
    }
    return Buffer.from(await doc.save());
}

async function getPdfInfo(buffer) {
    const doc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const pages = doc.getPages();
    return {
        pageCount: pages.length,
        title: doc.getTitle() || '',
        author: doc.getAuthor() || '',
        subject: doc.getSubject() || '',
        pages: pages.map((p, i) => {
            const { width, height } = p.getSize();
            return { number: i + 1, width: Math.round(width), height: Math.round(height), rotation: p.getRotation().angle };
        }),
    };
}

function parseRange(range, total) {
    const indices = [];
    for (const part of range.split(',')) {
        const trimmed = part.trim();
        if (trimmed.includes('-')) {
            const [a, b] = trimmed.split('-').map(Number);
            for (let i = Math.max(1, a); i <= Math.min(total, b); i++) indices.push(i - 1);
        } else {
            const n = Number(trimmed);
            if (n >= 1 && n <= total) indices.push(n - 1);
        }
    }
    return indices;
}

function getNumberPosition(position, pageWidth, textWidth, fontSize) {
    const margin = 40;
    const positions = {
        'bottom-left': { x: margin, y: margin },
        'bottom-center': { x: pageWidth / 2 - textWidth / 2, y: margin },
        'bottom-right': { x: pageWidth - textWidth - margin, y: margin },
        'top-left': { x: margin, y: 800 },
        'top-center': { x: pageWidth / 2 - textWidth / 2, y: 800 },
        'top-right': { x: pageWidth - textWidth - margin, y: 800 },
    };
    return positions[position] || positions['bottom-center'];
}

module.exports = { mergePdfs, splitPdf, extractPages, deletePages, rotatePages, addWatermark, addPageNumbers, getPdfInfo };
