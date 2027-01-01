const DAY_MS = 86400000;

/* A date picked without a time is kept as midnight UTC, which west of UTC is the evening before. This gives the
   reader's own midnight of the day that was picked; a value that carries a time is a moment and stays as it is. */
export const storedDay = (value) => {
    if (!value) return null;
    const at = new Date(value);
    if (Number.isNaN(at.getTime())) return null;
    return at.getTime() % DAY_MS === 0 ? new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) : at;
};

/* The last moment of a day picked in a date field, where the person who picked it is. */
export const endOfPickedDay = (day) => {
    const [year, month, date] = String(day || "").split("-").map(Number);
    const at = new Date(year, month - 1, date, 23, 59, 59, 999);
    return Number.isNaN(at.getTime()) ? null : at;
};
