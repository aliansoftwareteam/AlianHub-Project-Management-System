const PREFIX = 'plugin:';
const DEFAULT_SIZE = { w: 4, h: 8 };

export const PLUGIN_FAMILY = { id: 'plugins', labelKey: 'Dash.family_plugins', questionKey: 'Dash.family_plugins_q' };

export const widgetCardKey = (pluginId, widgetKey) => `${PREFIX}${pluginId}:${widgetKey}`;

export function parseWidgetCardKey(cardKey) {
    if (typeof cardKey !== 'string' || !cardKey.startsWith(PREFIX)) return null;
    const rest = cardKey.slice(PREFIX.length);
    const at = rest.lastIndexOf(':');
    if (at <= 0 || at === rest.length - 1) return null;
    return { pluginId: rest.slice(0, at), widgetKey: rest.slice(at + 1) };
}

export const isWidgetCardKey = (cardKey) => parseWidgetCardKey(cardKey) !== null;

/* Card-catalogue entries for the widgets of active plugins; a plugin's own words are shown as written, not translated. */
export function pluginWidgetEntries(plugins) {
    return (plugins || [])
        .filter((plugin) => plugin && plugin.status === 'active' && Array.isArray(plugin.widgets))
        .flatMap((plugin) => plugin.widgets
            .filter((widget) => widget && widget.key && widget.label)
            .map((widget) => {
                const size = { ...DEFAULT_SIZE, ...(widget.size || {}) };
                return {
                    key: widgetCardKey(plugin.pluginId, widget.key),
                    family: PLUGIN_FAMILY.id,
                    built: true,
                    title: widget.label,
                    answer: widget.description || '',
                    scope: plugin.name,
                    size: { ...size, minW: 3, maxW: 12, minH: 4, maxH: 22 },
                    period: null,
                    pluginId: plugin.pluginId,
                    widget,
                };
            }));
}
