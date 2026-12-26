let _lib = null;

export async function getPdfjs() {
    if (_lib) return _lib;
    const pdfjsLib = await import('pdfjs-dist');
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    }
    _lib = pdfjsLib;
    return pdfjsLib;
}

export async function openPdf(opts) {
    const lib = await getPdfjs();
    return lib.getDocument(opts).promise;
}

/* pdf.js 6 closes a document through the task that opened it; the document has no destroy(). */
export function closePdf(pdf) {
    return pdf?.loadingTask?.destroy();
}
