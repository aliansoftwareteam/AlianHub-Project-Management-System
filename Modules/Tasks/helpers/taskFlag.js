const FLAG_REASON_LIMIT = 500;

const reasonOf = (reason) => String(reason === undefined || reason === null ? '' : reason).trim().slice(0, FLAG_REASON_LIMIT);

const flagFieldsOf = ({ flagged, reason, userId, now = new Date() }) => {
    if (!flagged) return { fields: { flagged: false, flagReason: '', flaggedBy: '', flaggedAt: null }, reason: '' };
    const kept = reasonOf(reason);
    return { fields: { flagged: true, flagReason: kept, flaggedBy: String(userId || ''), flaggedAt: now }, reason: kept };
};

module.exports = { FLAG_REASON_LIMIT, reasonOf, flagFieldsOf };
