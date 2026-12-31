// An agent's comment used to be saved twice while it was posted, so rows from then differ by a few milliseconds.
const POSTING_MS = 1000;

export const wasEdited = ({ createdAt, updatedAt } = {}) => {
    if (!createdAt || !updatedAt) return false;
    return new Date(updatedAt).getTime() - new Date(createdAt).getTime() >= POSTING_MS;
};
