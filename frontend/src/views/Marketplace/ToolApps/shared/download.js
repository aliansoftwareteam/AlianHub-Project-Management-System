import JSZip from 'jszip';

export function downloadBlob(data, filename, type = 'application/octet-stream') {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    // Revoking in the same tick can cancel the download in Safari.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function zipFiles(files) {
    const zip = new JSZip();
    const used = new Set();
    for (const file of files) {
        let name = file.name;
        for (let n = 2; used.has(name); n++) name = file.name.replace(/(\.[^.]*)?$/, (ext) => ` (${n})${ext || ''}`);
        used.add(name);
        zip.file(name, file.data);
    }
    return zip.generateAsync({ type: 'blob' });
}

export async function downloadZip(files, zipName = 'files.zip') {
    downloadBlob(await zipFiles(files), zipName, 'application/zip');
}

/* A tool emits `done` with { data, filename, type } for one file, or { files, zipName } for several. */
export async function deliverResult(result, defaultMime) {
    if (!result) return;
    if (Array.isArray(result.files)) {
        if (result.files.length === 1) downloadBlob(result.files[0].data, result.files[0].name, result.files[0].type || defaultMime);
        else if (result.files.length) await downloadZip(result.files, result.zipName);
        return;
    }
    downloadBlob(result.data, result.filename || 'result', result.type || defaultMime);
}

export async function copyText(text) {
    if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
}

export function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB'];
    let value = bytes / 1024;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
    return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}
