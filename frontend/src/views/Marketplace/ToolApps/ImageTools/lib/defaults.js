/* Colours a user picks for the image they make. They are pixels in the result, not page styles, so they are not tokens. */
export const COLOURS = Object.freeze({
    white: '#ffffff',
    black: '#000000',
    watermark: '#ffffff',
    border: '#1f2937',
    padding: '#ffffff',
    caption: '#ffffff',
    captionStroke: '#000000',
    band: '#ffffff',
    bandText: '#111111',
    frameFrom: '#6366f1',
    frameTo: '#ec4899',
    iconBackground: '#ffffff',
    diff: [255, 0, 80],
});

export const FRAME_THEMES = Object.freeze({
    light: { bar: '#e8e8ec', field: '#ffffff', fieldText: '#555a64', title: '#3a3f47', line: '#d4d4da' },
    dark: { bar: '#2b2d33', field: '#1c1d21', fieldText: '#b4b8c0', title: '#d8dbe0', line: '#3a3c42' },
});

export const WINDOW_DOTS = Object.freeze(['#ff5f57', '#febc2e', '#28c840']);

export const SHADOW = 'rgba(0, 0, 0, 0.35)';
export const CHECKER = Object.freeze(['#ffffff', '#e5e7eb']);
