function templateTaskTypeStatusShape({ statusShape, name, value }) {
    if (statusShape === 'circle' || statusShape === 'diamond') return statusShape;
    const epicNames = ['epic', 'épico', 'epico'];
    const isEpic = [value, name].some((label) => epicNames.includes(String(label || '').trim().toLowerCase()));
    return isEpic ? 'diamond' : 'circle';
}

module.exports = { templateTaskTypeStatusShape };
