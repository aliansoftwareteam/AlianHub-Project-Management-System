import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { connectorApi } from "./connectorApi";

/* The tools of one connector page, shared by its two tabs. With a connection they are listed from the person's own
 * one and their levels can be set; without one they are the fixed preview the page was given. */
export const useConnectorTools = (connectionId, preview) => {
    const { t, te } = useI18n();

    const listed = ref([]);
    const listStatus = ref("");
    const loading = ref(false);
    const loadError = ref("");
    const saveError = ref("");
    const saved = ref("");
    const busy = ref("");

    const live = computed(() => Boolean(connectionId.value));
    const tools = computed(() => (live.value ? listed.value : preview.value));
    const toolName = (tool) => (tool.label && te(tool.label) ? t(tool.label) : tool.tool || tool.key);

    const load = async () => {
        const asked = connectionId.value;
        listed.value = [];
        listStatus.value = "";
        loadError.value = "";
        saveError.value = "";
        saved.value = "";
        if (!asked) return;
        loading.value = true;
        try {
            const out = await connectorApi.connectionTools(asked);
            if (asked !== connectionId.value) return;
            listed.value = out?.tools || [];
            listStatus.value = out?.status || "";
        } catch (e) {
            if (asked === connectionId.value) loadError.value = e.message || t("Connectors.detail.tools_failed");
        } finally {
            if (asked === connectionId.value) loading.value = false;
        }
    };

    const keep = (views) => {
        const byKey = new Map(views.map((view) => [view.key, view]));
        listed.value = listed.value.map((held) => (byKey.has(held.key) ? { ...held, ...byKey.get(held.key) } : held));
    };

    const save = async (mark, run, message) => {
        busy.value = mark;
        saveError.value = "";
        saved.value = "";
        try {
            keep(await run());
            saved.value = message();
        } catch (e) {
            saveError.value = e.message || t("Connectors.detail.tool_failed");
        } finally {
            busy.value = "";
        }
    };

    const change = (tool, fields, savedKey) => save(tool.key,
        async () => [await connectorApi.setTool(connectionId.value, tool.key, fields)],
        () => t(savedKey, { tool: toolName(tool) }));

    const setPermission = (tool, permission) => change(tool, { permission }, "Connectors.detail.permission_saved");
    const lookedAt = (tool) => change(tool, { lookedAt: true }, "Connectors.detail.looked_at_saved");
    const setGroup = (group, permission) => save(`group:${group.id}`,
        async () => (await connectorApi.setTools(connectionId.value, group.tools.map((tool) => tool.key), permission)).tools,
        () => t("Connectors.page.group_saved"));

    watch(connectionId, load, { immediate: true });

    return { tools, live, listStatus, loading, loadError, saveError, saved, busy, toolName, load, setPermission, lookedAt, setGroup };
};
