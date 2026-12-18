export const ICO_SIZES = [16, 32, 48];

export const ICON_SET = [
    { name: 'favicon-16x16.png', size: 16 },
    { name: 'favicon-32x32.png', size: 32 },
    { name: 'favicon-48x48.png', size: 48 },
    { name: 'apple-touch-icon.png', size: 180 },
    { name: 'android-chrome-192x192.png', size: 192 },
    { name: 'android-chrome-512x512.png', size: 512 },
];

/* An ICO file may hold PNG images directly; every browser since IE 11 reads them. */
export function buildIco(images) {
    const headerSize = 6 + images.length * 16;
    const total = headerSize + images.reduce((sum, image) => sum + image.bytes.length, 0);
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    view.setUint16(0, 0, true);
    view.setUint16(2, 1, true);
    view.setUint16(4, images.length, true);
    let offset = headerSize;
    images.forEach((image, i) => {
        const entry = 6 + i * 16;
        out[entry] = image.size >= 256 ? 0 : image.size;
        out[entry + 1] = image.size >= 256 ? 0 : image.size;
        view.setUint16(entry + 4, 1, true);
        view.setUint16(entry + 6, 32, true);
        view.setUint32(entry + 8, image.bytes.length, true);
        view.setUint32(entry + 12, offset, true);
        out.set(image.bytes, offset);
        offset += image.bytes.length;
    });
    return out;
}

export function webManifest(name, themeColor) {
    return JSON.stringify({
        name,
        short_name: name,
        icons: [
            { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
        theme_color: themeColor,
        background_color: themeColor,
        display: 'standalone',
    }, null, 2);
}

export const HEAD_TAGS = [
    '<link rel="icon" href="/favicon.ico" sizes="48x48">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
].join('\n');
