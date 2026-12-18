const atLeastOne = (value) => Math.max(1, Math.round(value));
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function resizeTarget(source, { mode = 'pixels', width, height, percent = 100, lock = true }) {
    if (mode === 'percent') {
        const scale = Math.max(0, Number(percent) || 0) / 100;
        return { width: atLeastOne(source.width * scale), height: atLeastOne(source.height * scale) };
    }
    const w = Number(width) || 0;
    const h = Number(height) || 0;
    if (!lock) return { width: atLeastOne(w || source.width), height: atLeastOne(h || source.height) };
    if (w) return { width: atLeastOne(w), height: atLeastOne((w * source.height) / source.width) };
    if (h) return { width: atLeastOne((h * source.width) / source.height), height: atLeastOne(h) };
    return { width: source.width, height: source.height };
}

export function linkedSide(source, value, changed) {
    const v = Number(value) || 0;
    if (!v) return 0;
    return changed === 'width' ? atLeastOne((v * source.height) / source.width) : atLeastOne((v * source.width) / source.height);
}

/* Shrinks to fit inside the box and never enlarges. */
export function fitInside(source, maxWidth, maxHeight) {
    const scale = Math.min(1, maxWidth ? maxWidth / source.width : 1, maxHeight ? maxHeight / source.height : 1);
    return { width: atLeastOne(source.width * scale), height: atLeastOne(source.height * scale) };
}

export function clampRect(rect, width, height) {
    const w = clamp(Math.round(rect.w), 1, width);
    const h = clamp(Math.round(rect.h), 1, height);
    return { x: clamp(Math.round(rect.x), 0, width - w), y: clamp(Math.round(rect.y), 0, height - h), w, h };
}

export function largestRect(width, height, ratio) {
    if (!ratio) return { x: 0, y: 0, w: width, h: height };
    let w = width;
    let h = w / ratio;
    if (h > height) { h = height; w = h * ratio; }
    return clampRect({ x: (width - w) / 2, y: (height - h) / 2, w, h }, width, height);
}

/* Keeps the centre and as much of the area as the image allows. */
export function applyRatio(rect, ratio, width, height) {
    if (!ratio) return clampRect(rect, width, height);
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    let w = Math.sqrt(rect.w * rect.h * ratio);
    let h = w / ratio;
    const fit = Math.min(1, width / w, height / h);
    w *= fit;
    h *= fit;
    return clampRect({ x: cx - w / 2, y: cy - h / 2, w, h }, width, height);
}

export function rotatedSize(width, height, degrees) {
    const rad = (degrees * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const round = (value) => atLeastOne(Math.round(value * 1e6) / 1e6);
    return { width: round(width * cos + height * sin), height: round(width * sin + height * cos) };
}

export function gridTiles(width, height, rows, cols) {
    const r = clamp(Math.floor(rows) || 1, 1, Math.min(height, 50));
    const c = clamp(Math.floor(cols) || 1, 1, Math.min(width, 50));
    const edges = (size, count) => Array.from({ length: count + 1 }, (_, i) => Math.round((size * i) / count));
    const xs = edges(width, c);
    const ys = edges(height, r);
    const tiles = [];
    for (let row = 0; row < r; row++) {
        for (let col = 0; col < c; col++) tiles.push({ row: row + 1, col: col + 1, x: xs[col], y: ys[row], w: xs[col + 1] - xs[col], h: ys[row + 1] - ys[row] });
    }
    return tiles;
}

export function stackLayout(sizes, { direction = 'horizontal', gap = 0, align = 'center', match = false } = {}) {
    if (!sizes.length) return { width: 0, height: 0, items: [] };
    const across = direction === 'horizontal' ? 'height' : 'width';
    const target = match ? Math.max(...sizes.map((size) => size[across])) : 0;
    const scaled = sizes.map((size) => {
        if (!match) return { w: size.width, h: size.height };
        const scale = target / size[across];
        return { w: atLeastOne(size.width * scale), h: atLeastOne(size.height * scale) };
    });
    const g = Math.max(0, Math.round(gap));
    const horizontal = direction === 'horizontal';
    const span = Math.max(...scaled.map((item) => (horizontal ? item.h : item.w)));
    const along = scaled.reduce((sum, item) => sum + (horizontal ? item.w : item.h), 0) + g * (scaled.length - 1);
    const offset = (free) => (align === 'start' ? 0 : align === 'end' ? free : Math.round(free / 2));
    let cursor = 0;
    const items = scaled.map((item) => {
        const placed = horizontal
            ? { x: cursor, y: offset(span - item.h), w: item.w, h: item.h }
            : { x: offset(span - item.w), y: cursor, w: item.w, h: item.h };
        cursor += (horizontal ? item.w : item.h) + g;
        return placed;
    });
    return horizontal ? { width: along, height: span, items } : { width: span, height: along, items };
}

export const POSITIONS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'];

export function anchorAt(position, box, item, margin = 0) {
    const [vertical, horizontal] = position === 'center' ? ['center', 'center']
        : position.includes('-') ? position.split('-')
            : ['top', 'bottom'].includes(position) ? [position, 'center'] : ['center', position];
    const x = horizontal === 'left' ? margin : horizontal === 'right' ? box.width - item.width - margin : (box.width - item.width) / 2;
    const y = vertical === 'top' ? margin : vertical === 'bottom' ? box.height - item.height - margin : (box.height - item.height) / 2;
    return { x: Math.round(x), y: Math.round(y) };
}

/* Tile centres on a grid wide enough to still cover the image once rotated. */
export function tileCentres(box, item, gap) {
    const stepX = Math.max(1, item.width + gap);
    const stepY = Math.max(1, item.height + gap);
    const reach = Math.hypot(box.width, box.height);
    const cx = box.width / 2;
    const cy = box.height / 2;
    const half = Math.ceil(reach / 2 / Math.min(stepX, stepY)) + 1;
    const centres = [];
    for (let row = -half; row <= half; row++) {
        const shift = row % 2 ? stepX / 2 : 0;
        for (let col = -half; col <= half; col++) {
            const x = cx + col * stepX + shift;
            const y = cy + row * stepY;
            if (Math.abs(x - cx) <= reach / 2 + stepX && Math.abs(y - cy) <= reach / 2 + stepY) centres.push({ x, y });
        }
    }
    return centres.slice(0, 4000);
}

export function centreSquare(source) {
    const side = Math.min(source.width, source.height);
    return { x: (source.width - side) / 2, y: (source.height - side) / 2, w: side, h: side };
}
