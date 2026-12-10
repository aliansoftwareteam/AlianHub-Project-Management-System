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
