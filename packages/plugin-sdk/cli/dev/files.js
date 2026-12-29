import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { isShown } from './devFile.js';

const TYPES = {
    '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webm': 'video/webm',
};

/** Only a browser on this computer that was sent to this address may ask: a page elsewhere could point its own name at 127.0.0.1. */
export const isLocalRequest = (request, port) => ['127.0.0.1', 'localhost', '[::1]'].some((host) => request.headers.host === `${host}:${port}`);

export function sendText(response, status, text, headers = {}) {
    response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    response.end(text);
}

/**
 * The file a request path names inside `folder` (a real path), or null. The path is checked twice: as it is
 * written, and again after links and Windows short names are followed.
 */
export async function findFile(folder, path) {
    let names;
    try {
        names = decodeURIComponent(path);
    } catch {
        return null;
    }
    if (/[\0\\:]/.test(names)) return null;
    names = names.split('/').filter(Boolean);
    if (names.some((name) => name.startsWith('.'))) return null;

    const look = async (target) => {
        const real = await realpath(target).catch(() => null);
        return real && isShown(folder, real) ? { path: real, info: await stat(real) } : null;
    };
    const found = await look(join(folder, ...names));
    if (!found) return null;
    if (found.info.isFile()) return { ...found, isFolder: false };
    if (!found.info.isDirectory()) return null;
    const index = await look(join(found.path, 'index.html'));
    return index && index.info.isFile() ? { ...index, isFolder: true } : null;
}

export function filesHandler({ map, port }) {
    return async function handle(request, response) {
        if (!isLocalRequest(request, port())) return sendText(response, 403, 'Open this address on this computer only.');
        if (request.method !== 'GET' && request.method !== 'HEAD') return sendText(response, 405, 'Only files are served here.', { Allow: 'GET, HEAD' });

        const [path] = request.url.split('?');
        const entry = map().filter(({ folder }) => folder).find(({ prefix }) => path.startsWith(prefix));
        const file = entry ? await findFile(entry.folder, path.slice(entry.prefix.length)) : null;
        if (!file) return sendText(response, 404, `There is no file for ${path}`);
        if (file.isFolder && !path.endsWith('/')) return sendText(response, 301, '', { Location: `${path}/` });

        response.writeHead(200, {
            'Content-Type': TYPES[extname(file.path).toLowerCase()] || 'application/octet-stream',
            'Content-Length': file.info.size,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Cross-Origin-Resource-Policy': 'same-site',
        });
        if (request.method === 'HEAD') return response.end();
        return createReadStream(file.path).on('error', () => response.destroy()).pipe(response);
    };
}
