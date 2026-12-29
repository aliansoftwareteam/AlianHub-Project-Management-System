import { makeCanvas, context2d } from './canvas';
import { rotatedSize, anchorAt, tileCentres } from './geometry';
import { adjustPixels, boxBlur, sharpen, pixelateRegion, blurRegion } from './pixels';
import { wrapLines, FONTS, frameLayout, barFor } from './textLayout';
import { FRAME_THEMES, WINDOW_DOTS, SHADOW } from './defaults';

function fill(ctx, colour, width, height) {
    if (!colour) return;
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, width, height);
}

function roundedPath(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

export function renderScaled(source, width, height, background) {
    const canvas = makeCanvas(width, height);
    const ctx = context2d(canvas);
    fill(ctx, background, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
}

export function renderCrop(source, rect, { circle = false, background } = {}) {
    const canvas = makeCanvas(rect.w, rect.h);
    const ctx = context2d(canvas);
    if (circle) {
        ctx.beginPath();
        ctx.ellipse(rect.w / 2, rect.h / 2, rect.w / 2, rect.h / 2, 0, 0, Math.PI * 2);
        ctx.clip();
    }
    fill(ctx, background, rect.w, rect.h);
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
    return canvas;
}

export function renderRotate(source, width, height, { angle = 0, flipH = false, flipV = false, background } = {}) {
    const size = rotatedSize(width, height, angle);
    const canvas = makeCanvas(size.width, size.height);
    const ctx = context2d(canvas);
    fill(ctx, background, size.width, size.height);
    ctx.translate(size.width / 2, size.height / 2);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(source, -width / 2, -height / 2, width, height);
    return canvas;
}

/* blur is a radius per 1000 px of the longer side, so a preview and the full-size result look alike. */
export function renderAdjust(source, width, height, adjust) {
    const canvas = renderScaled(source, width, height);
    const ctx = context2d(canvas);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    adjustPixels(image.data, adjust);
    if (adjust.blur) boxBlur(image.data, canvas.width, canvas.height, (adjust.blur * Math.max(canvas.width, canvas.height)) / 1000);
    if (adjust.sharpen) sharpen(image.data, canvas.width, canvas.height, adjust.sharpen);
    ctx.putImageData(image, 0, 0);
    return canvas;
}

export function renderRegions(source, width, height, regions, { mode = 'pixelate', strength = 50, scale = 1 } = {}) {
    const canvas = renderScaled(source, width, height);
    if (!regions.length) return canvas;
    const ctx = context2d(canvas);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const amount = Math.max(2, (Math.max(canvas.width, canvas.height) * strength) / 2000);
    regions.forEach((region) => {
        const rect = { x: region.x * scale, y: region.y * scale, w: region.w * scale, h: region.h * scale };
        if (mode === 'blur') blurRegion(image.data, canvas.width, canvas.height, rect, amount);
        else pixelateRegion(image.data, canvas.width, canvas.height, rect, amount * 2);
    });
    ctx.putImageData(image, 0, 0);
    return canvas;
}

export function borderLayout(width, height, { padding = 0, border = 0 }, scale = 1) {
    const inset = Math.round((padding + border) * scale);
    return { width: width + inset * 2, height: height + inset * 2, inset };
}

export function renderBorder(source, width, height, options, scale = 1) {
    const { padding = 0, paddingColour, border = 0, borderColour, radius = 0 } = options;
    const layout = borderLayout(width, height, options, scale);
    const canvas = makeCanvas(layout.width, layout.height);
    const ctx = context2d(canvas);
    const r = radius * scale;
    roundedPath(ctx, 0, 0, layout.width, layout.height, r);
    ctx.clip();
    if (border) fill(ctx, borderColour, layout.width, layout.height);
    const b = Math.round(border * scale);
    if (padding) {
        ctx.save();
        roundedPath(ctx, b, b, layout.width - b * 2, layout.height - b * 2, Math.max(0, r - b));
        ctx.clip();
        ctx.clearRect(0, 0, layout.width, layout.height);
        fill(ctx, paddingColour, layout.width, layout.height);
        ctx.restore();
    }
    ctx.save();
    roundedPath(ctx, layout.inset, layout.inset, width, height, Math.max(0, r - layout.inset));
    ctx.clip();
    ctx.clearRect(layout.inset, layout.inset, width, height);
    ctx.drawImage(source, layout.inset, layout.inset, width, height);
    ctx.restore();
    return canvas;
}

function watermarkItem(ctx, width, opts, logo) {
    if (opts.mode === 'image' && logo) {
        const w = Math.max(1, (width * opts.logoScale) / 100);
        return { width: w, height: (w * logo.height) / logo.width, draw: (x, y, w2, h2) => ctx.drawImage(logo.source, x, y, w2, h2) };
    }
    const size = Math.max(4, (width * opts.fontSize) / 100);
    ctx.font = `700 ${size}px ${FONTS.sans}`;
    const metrics = ctx.measureText(opts.text);
    return {
        width: metrics.width,
        height: size,
        draw: (x, y) => {
            ctx.fillStyle = opts.colour;
            ctx.textBaseline = 'top';
            ctx.fillText(opts.text, x, y);
        },
    };
}

export function renderWatermark(source, width, height, opts, logo) {
    const canvas = renderScaled(source, width, height);
    const ctx = context2d(canvas);
    if ((opts.mode === 'image' && !logo) || (opts.mode !== 'image' && !String(opts.text || '').trim())) return canvas;
    ctx.globalAlpha = Math.max(0, Math.min(1, opts.opacity));
    const item = watermarkItem(ctx, width, opts, logo);
    const angle = (opts.rotation * Math.PI) / 180;
    const drawAt = (cx, cy) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        item.draw(-item.width / 2, -item.height / 2, item.width, item.height);
        ctx.restore();
    };
    if (opts.position === 'tile') {
        const gap = (width * opts.gap) / 100;
        tileCentres({ width, height }, item, gap).forEach((c) => drawAt(c.x, c.y));
    } else {
        const margin = (width * opts.margin) / 100;
        const at = anchorAt(opts.position, { width, height }, item, margin);
        drawAt(at.x + item.width / 2, at.y + item.height / 2);
    }
    return canvas;
}

export function renderStack(sources, layout, background) {
    const canvas = makeCanvas(layout.width, layout.height);
    const ctx = context2d(canvas);
    fill(ctx, background, layout.width, layout.height);
    layout.items.forEach((item, i) => ctx.drawImage(sources[i], item.x, item.y, item.w, item.h));
    return canvas;
}

function drawCaption(ctx, text, opts, width, y, anchor) {
    const size = Math.max(6, (width * opts.fontSize) / 100);
    ctx.font = `${opts.font === 'impact' ? 400 : 700} ${size}px ${FONTS[opts.font] || FONTS.impact}`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    const value = opts.uppercase ? text.toUpperCase() : text;
    const lines = wrapLines(value, width * 0.92, (line) => ctx.measureText(line).width);
    const lineHeight = size * 1.15;
    const blockTop = anchor === 'bottom' ? y - lines.length * lineHeight : y;
    lines.forEach((line, i) => {
        const baseline = blockTop + i * lineHeight + size * 0.9;
        if (opts.stroke > 0) {
            ctx.lineWidth = (size * opts.stroke) / 100;
            ctx.strokeStyle = opts.strokeColour;
            ctx.strokeText(line, width / 2, baseline);
        }
        ctx.fillStyle = opts.colour;
        ctx.fillText(line, width / 2, baseline);
    });
    return lines.length * lineHeight;
}

/* In band mode the captions sit on solid bars added above and below, so they never cover the picture. */
export function renderText(source, width, height, opts) {
    const band = opts.mode === 'band';
    const measureCanvas = makeCanvas(1, 1);
    const measure = context2d(measureCanvas);
    const bandFor = (text) => {
        if (!band || !String(text || '').trim()) return 0;
        const size = Math.max(6, (width * opts.fontSize) / 100);
        measure.font = `${opts.font === 'impact' ? 400 : 700} ${size}px ${FONTS[opts.font] || FONTS.impact}`;
        const value = opts.uppercase ? text.toUpperCase() : text;
        return Math.round(wrapLines(value, width * 0.92, (line) => measure.measureText(line).width).length * size * 1.15 + size * 0.8);
    };
    const top = bandFor(opts.top);
    const bottom = bandFor(opts.bottom);
    const canvas = makeCanvas(width, height + top + bottom);
    const ctx = context2d(canvas);
    fill(ctx, band ? opts.bandColour : null, canvas.width, canvas.height);
    ctx.drawImage(source, 0, top, width, height);
    const pad = band ? Math.max(6, (width * opts.fontSize) / 250) : height * 0.03;
    if (String(opts.top || '').trim()) drawCaption(ctx, opts.top, opts, width, pad, 'top');
    if (String(opts.bottom || '').trim()) drawCaption(ctx, opts.bottom, opts, width, canvas.height - pad, 'bottom');
    return canvas;
}

function drawBackground(ctx, width, height, opts) {
    if (opts.background === 'transparent') return;
    if (opts.background === 'gradient') {
        const gradient = ctx.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, opts.from);
        gradient.addColorStop(1, opts.to);
        ctx.fillStyle = gradient;
    } else ctx.fillStyle = opts.from;
    ctx.fillRect(0, 0, width, height);
}

function drawBar(ctx, layout, opts, theme, scale) {
    const { x, y, w } = layout.window;
    const bar = layout.bar;
    ctx.fillStyle = theme.bar;
    ctx.fillRect(x, y, w, bar);
    ctx.fillStyle = theme.line;
    ctx.fillRect(x, y + bar - Math.max(1, scale), w, Math.max(1, scale));
    const dot = bar * 0.22;
    WINDOW_DOTS.forEach((colour, i) => {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(x + bar * 0.6 + i * dot * 3, y + bar / 2, dot, 0, Math.PI * 2);
        ctx.fill();
    });
    ctx.textBaseline = 'middle';
    ctx.font = `${bar * 0.42}px ${FONTS.sans}`;
    if (opts.style === 'browser') {
        const fieldX = x + bar * 0.6 + dot * 9 + bar * 0.4;
        const fieldW = Math.max(0, w - (fieldX - x) - bar * 0.6);
        ctx.fillStyle = theme.field;
        roundedPath(ctx, fieldX, y + bar * 0.2, fieldW, bar * 0.6, bar * 0.3);
        ctx.fill();
        ctx.fillStyle = theme.fieldText;
        ctx.textAlign = 'left';
        ctx.save();
        ctx.beginPath();
        ctx.rect(fieldX, y, fieldW - bar * 0.4, bar);
        ctx.clip();
        ctx.fillText(opts.label || '', fieldX + bar * 0.4, y + bar / 2);
        ctx.restore();
    } else if (opts.label) {
        ctx.fillStyle = theme.title;
        ctx.textAlign = 'center';
        ctx.fillText(opts.label, x + w / 2, y + bar / 2, Math.max(0, w - bar * 4));
    }
}

export function renderFrame(source, width, height, opts, scale = 1) {
    const layout = frameLayout({ width, height }, { style: opts.style, padding: opts.padding * scale, barHeight: barFor(width / scale) * scale });
    const canvas = makeCanvas(layout.width, layout.height);
    const ctx = context2d(canvas);
    drawBackground(ctx, layout.width, layout.height, opts);
    const theme = FRAME_THEMES[opts.theme] || FRAME_THEMES.light;
    const { x, y, w, h } = layout.window;
    const radius = opts.radius * scale;
    if (opts.shadow) {
        ctx.save();
        ctx.shadowColor = SHADOW;
        ctx.shadowBlur = opts.shadow * scale;
        ctx.shadowOffsetY = (opts.shadow * scale) / 3;
        ctx.fillStyle = theme.bar;
        roundedPath(ctx, x, y, w, h, radius);
        ctx.fill();
        ctx.restore();
    }
    ctx.save();
    roundedPath(ctx, x, y, w, h, radius);
    ctx.clip();
    if (layout.bar) drawBar(ctx, layout, opts, theme, scale);
    ctx.drawImage(source, layout.content.x, layout.content.y, width, height);
    ctx.restore();
    return canvas;
}

export function renderIcon(source, size, crop, { background, padding = 0, radius = 0 } = {}) {
    const canvas = makeCanvas(size, size);
    const ctx = context2d(canvas);
    roundedPath(ctx, 0, 0, size, size, (size * radius) / 100);
    ctx.clip();
    fill(ctx, background, size, size);
    const inset = (size * padding) / 100;
    ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, inset, inset, size - inset * 2, size - inset * 2);
    return canvas;
}
