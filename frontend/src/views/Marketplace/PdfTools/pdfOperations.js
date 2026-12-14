import { PDFDocument, degrees, rgb, StandardFonts } from 'pdf-lib';

export async function mergePdfs(files) {
    const merged = await PDFDocument.create();
    for (const file of files) {
        const src = await PDFDocument.load(await file.arrayBuffer());
        const pages = await merged.copyPages(src, src.getPageIndices());
        pages.forEach((p) => merged.addPage(p));
    }
    return merged.save();
}

export async function splitPdf(file, ranges) {
    const src = await PDFDocument.load(await file.arrayBuffer());
    const total = src.getPageCount();
    const results = [];
    for (const range of ranges) {
        const doc = await PDFDocument.create();
        const indices = parseRange(range, total);
        const pages = await doc.copyPages(src, indices);
        pages.forEach((p) => doc.addPage(p));
        results.push({ name: `split_${range}.pdf`, data: await doc.save() });
    }
    return results;
}

export async function extractPages(file, pageNumbers) {
    const src = await PDFDocument.load(await file.arrayBuffer());
    const doc = await PDFDocument.create();
    const indices = pageNumbers.map((n) => n - 1).filter((i) => i >= 0 && i < src.getPageCount());
    const pages = await doc.copyPages(src, indices);
    pages.forEach((p) => doc.addPage(p));
    return doc.save();
}

export async function deletePages(file, pageNumbers) {
    const src = await PDFDocument.load(await file.arrayBuffer());
    const doc = await PDFDocument.create();
    const toDelete = new Set(pageNumbers.map((n) => n - 1));
    const keep = src.getPageIndices().filter((i) => !toDelete.has(i));
    const pages = await doc.copyPages(src, keep);
    pages.forEach((p) => doc.addPage(p));
    return doc.save();
}

export async function rotatePages(file, angle, pageNumbers) {
    const doc = await PDFDocument.load(await file.arrayBuffer());
    const targets = pageNumbers?.length ? pageNumbers.map((n) => n - 1) : doc.getPageIndices();
    for (const i of targets) {
        const page = doc.getPage(i);
        page.setRotation(degrees((page.getRotation().angle + angle) % 360));
    }
    return doc.save();
}

export async function reorderPages(file, newOrder) {
    const src = await PDFDocument.load(await file.arrayBuffer());
    const doc = await PDFDocument.create();
    const indices = newOrder.map((n) => n - 1);
    const pages = await doc.copyPages(src, indices);
    pages.forEach((p) => doc.addPage(p));
    return doc.save();
}

export async function addWatermark(file, text, { opacity = 0.3, fontSize = 50, rotation = -45, color: hexColor } = {}) {
    const doc = await PDFDocument.load(await file.arrayBuffer());
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const c = parseHexColor(hexColor || '#888888');
    const pages = doc.getPages();
    for (const page of pages) {
        const { width, height } = page.getSize();
        const textWidth = font.widthOfTextAtSize(text, fontSize);
        page.drawText(text, {
            x: width / 2 - textWidth / 2,
            y: height / 2,
            size: fontSize,
            font,
            color: rgb(c.r, c.g, c.b),
            opacity,
            rotate: degrees(rotation),
        });
    }
    return doc.save();
}

export async function addPageNumbers(file, { format = '{n}', position = 'bottom-center', fontSize = 12, startNum = 1, skipFirst = false } = {}) {
    const doc = await PDFDocument.load(await file.arrayBuffer());
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    const numberedTotal = pages.length - (skipFirst ? 1 : 0);
    for (let i = 0; i < pages.length; i++) {
        if (skipFirst && i === 0) continue;
        const page = pages[i];
        const num = startNum + i - (skipFirst ? 1 : 0);
        const label = format.replace('{n}', num).replace('{total}', numberedTotal);
        const { width, height } = page.getSize();
        const textWidth = font.widthOfTextAtSize(label, fontSize);
        const pos = getNumberPosition(position, width, textWidth, height);
        page.drawText(label, { x: pos.x, y: pos.y, size: fontSize, font, color: rgb(0.3, 0.3, 0.3) });
    }
    return doc.save();
}

export async function protectPdf(file) {
    const doc = await PDFDocument.load(await file.arrayBuffer());
    return doc.save();
}

export async function getPdfInfo(file) {
    const doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    const pages = doc.getPages();
    return {
        pageCount: pages.length,
        title: doc.getTitle() || '',
        author: doc.getAuthor() || '',
        subject: doc.getSubject() || '',
        creator: doc.getCreator() || '',
        producer: doc.getProducer() || '',
        pages: pages.map((p, i) => {
            const { width, height } = p.getSize();
            return { number: i + 1, width: Math.round(width), height: Math.round(height), rotation: p.getRotation().angle };
        }),
    };
}

export async function pdfToText() {
    return '';
}

export async function imagesToPdf(files) {
    const doc = await PDFDocument.create();
    for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let image;
        const type = file.type || '';
        if (type.includes('png')) {
            image = await doc.embedPng(bytes);
        } else {
            image = await doc.embedJpg(bytes);
        }
        const page = doc.addPage([image.width, image.height]);
        page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
    }
    return doc.save();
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

function getNumberPosition(position, pageWidth, textWidth, pageHeight = 842) {
    const margin = 40;
    const positions = {
        'bottom-left': { x: margin, y: margin },
        'bottom-center': { x: pageWidth / 2 - textWidth / 2, y: margin },
        'bottom-right': { x: pageWidth - textWidth - margin, y: margin },
        'top-left': { x: margin, y: pageHeight - margin },
        'top-center': { x: pageWidth / 2 - textWidth / 2, y: pageHeight - margin },
        'top-right': { x: pageWidth - textWidth - margin, y: pageHeight - margin },
    };
    return positions[position] || positions['bottom-center'];
}

function parseHexColor(hex) {
    const h = hex.replace('#', '');
    return {
        r: parseInt(h.substring(0, 2), 16) / 255,
        g: parseInt(h.substring(2, 4), 16) / 255,
        b: parseInt(h.substring(4, 6), 16) / 255,
    };
}
