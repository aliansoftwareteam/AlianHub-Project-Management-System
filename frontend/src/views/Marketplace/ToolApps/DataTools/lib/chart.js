import { toNumber } from './table';

export const MAX_GROUPS = 40;
export const SERIES_COLOURS = ['var(--brand)', 'var(--ok)', 'var(--warn)', 'var(--danger)', 'var(--agent)', 'var(--brand-deep)', 'var(--ok-ink)', 'var(--warn-ink)', 'var(--danger-ink)', 'var(--agent-ink)'];

export const colourAt = (index) => SERIES_COLOURS[index % SERIES_COLOURS.length];

/* Rows with the same label are combined, in the order labels first appear. */
export function aggregate(body, labelColumn, valueColumn, how = 'sum') {
    const groups = new Map();
    for (const row of body) {
        const label = String(row[labelColumn] ?? '').trim();
        if (!label) continue;
        const number = toNumber(row[valueColumn]);
        if (how !== 'count' && number === null) continue;
        const group = groups.get(label) || { label, total: 0, count: 0 };
        group.total += number ?? 0;
        group.count += 1;
        groups.set(label, group);
    }
    const all = [...groups.values()].map((group) => ({
        label: group.label,
        value: how === 'count' ? group.count : how === 'avg' ? group.total / group.count : group.total,
    }));
    return { points: all.slice(0, MAX_GROUPS), capped: all.length > MAX_GROUPS };
}

export function niceMax(value) {
    if (value <= 0) return 1;
    const power = 10 ** Math.floor(Math.log10(value));
    const step = [1, 2, 2.5, 5, 10].find((n) => n * power >= value);
    return step * power;
}

export function scaleOf(points) {
    const values = points.map((point) => point.value);
    const max = niceMax(Math.max(0, ...values));
    const min = Math.min(0, ...values);
    const low = min < 0 ? -niceMax(-min) : 0;
    return { min: low, max, ticks: Array.from({ length: 5 }, (_, i) => low + ((max - low) * i) / 4) };
}

export function barLayout(points, { width, height, pad = 40 }) {
    const { min, max, ticks } = scaleOf(points);
    const plotH = height - pad * 2;
    const y = (value) => pad + plotH - ((value - min) / (max - min)) * plotH;
    const slot = (width - pad * 2) / Math.max(1, points.length);
    const bars = points.map((point, index) => {
        const top = y(Math.max(0, point.value));
        const bottom = y(Math.min(0, point.value));
        return { ...point, x: pad + slot * index + slot * 0.15, width: slot * 0.7, y: top, height: Math.max(0, bottom - top), cx: pad + slot * (index + 0.5) };
    });
    return { bars, ticks: ticks.map((value) => ({ value, y: y(value) })), zero: y(0) };
}

export function lineLayout(points, { width, height, pad = 40 }) {
    const { min, max, ticks } = scaleOf(points);
    const plotH = height - pad * 2;
    const y = (value) => pad + plotH - ((value - min) / (max - min)) * plotH;
    const step = points.length > 1 ? (width - pad * 2) / (points.length - 1) : 0;
    const dots = points.map((point, index) => ({ ...point, x: points.length > 1 ? pad + step * index : width / 2, y: y(point.value) }));
    const path = dots.map((dot, index) => `${index ? 'L' : 'M'}${dot.x.toFixed(2)},${dot.y.toFixed(2)}`).join(' ');
    return { dots, path, ticks: ticks.map((value) => ({ value, y: y(value) })), zero: y(0) };
}

/* Pie slices take only positive values; a single slice is drawn as two half arcs because an SVG arc cannot close on itself. */
export function pieLayout(points, { cx, cy, r }) {
    const positive = points.filter((point) => point.value > 0);
    const total = positive.reduce((sum, point) => sum + point.value, 0);
    if (!total) return [];
    let angle = -Math.PI / 2;
    const at = (a) => `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
    return positive.map((point, index) => {
        const share = point.value / total;
        const start = angle;
        const end = angle + share * Math.PI * 2;
        angle = end;
        const path = share >= 0.9999
            ? `M${at(start)} A${r},${r} 0 1 1 ${at(start + Math.PI)} A${r},${r} 0 1 1 ${at(start)} Z`
            : `M${cx},${cy} L${at(start)} A${r},${r} 0 ${share > 0.5 ? 1 : 0} 1 ${at(end)} Z`;
        return { ...point, share, path, colour: colourAt(index) };
    });
}

export function formatValue(value) {
    if (!Number.isFinite(value)) return '';
    const abs = Math.abs(value);
    if (abs >= 1e9) return `${+(value / 1e9).toFixed(1)}B`;
    if (abs >= 1e6) return `${+(value / 1e6).toFixed(1)}M`;
    if (abs >= 1e4) return `${+(value / 1e3).toFixed(1)}K`;
    return String(+value.toFixed(2));
}
