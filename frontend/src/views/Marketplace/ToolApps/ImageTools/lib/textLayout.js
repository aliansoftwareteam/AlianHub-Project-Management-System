/* Greedy word wrap; a word wider than the line is broken by characters. */
export function wrapLines(text, maxWidth, measure) {
    const lines = [];
    String(text || '').split(/\r?\n/).forEach((paragraph) => {
        let line = '';
        paragraph.split(/\s+/).filter(Boolean).forEach((word) => {
            const candidate = line ? `${line} ${word}` : word;
            if (measure(candidate) <= maxWidth) { line = candidate; return; }
            if (line) lines.push(line);
            line = '';
            let piece = '';
            for (const char of word) {
                if (measure(piece + char) > maxWidth && piece) { lines.push(piece); piece = ''; }
                piece += char;
            }
            line = piece;
        });
        lines.push(line);
    });
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    return lines;
}

export const FONTS = {
    impact: 'Impact, "Anton", "Arial Black", sans-serif',
    sans: 'system-ui, "Segoe UI", Arial, sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    mono: 'ui-monospace, Consolas, "Courier New", monospace',
};

export const barFor = (width) => Math.max(28, Math.round(Math.min(width, 1600) * 0.035));

export function frameLayout(size, { style = 'browser', padding = 64, barHeight = 0 } = {}) {
    const bar = style === 'none' ? 0 : Math.max(1, Math.round(barHeight || barFor(size.width)));
    const pad = Math.max(0, Math.round(padding));
    const window = { x: pad, y: pad, w: size.width, h: size.height + bar };
    return { width: size.width + pad * 2, height: size.height + bar + pad * 2, bar, window, content: { x: pad, y: pad + bar, w: size.width, h: size.height } };
}
