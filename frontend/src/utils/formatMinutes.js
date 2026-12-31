/** Minutes to "5h", "5h 12m", "45m" or "0h". */
export function formatMinutes(min) {
    const n = Number(min) || 0;
    if (n <= 0) return '0h';
    const total = Math.round(n);
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h === 0) return `${m}m`;
    return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}m`;
}
