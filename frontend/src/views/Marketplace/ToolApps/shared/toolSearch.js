const fold = (text) => String(text || '').toLowerCase();

export function matchingTools(tools, query, translate) {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return tools;
    return tools.filter((tool) => {
        const haystack = [translate(tool.name), translate(tool.desc), tool.id, ...(tool.keywords || [])].map(fold).join(' ');
        return words.every((word) => haystack.includes(word));
    });
}
