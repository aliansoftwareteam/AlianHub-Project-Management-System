<template>
    <div class="yc">
        <p v-if="notice" class="yc__notice" role="status" data-test="yc-notice">{{ notice }}</p>
        <ul class="yc__list" role="list">
            <li
                v-for="item in items"
                :key="item.key"
                class="yc-row"
                :class="{ 'yc-row--attention': item.attention }"
                :data-test="`cx-mine-${item.provider}`"
            >
                <button type="button" class="yc-row__open" :aria-label="$t('Connectors.screen.open_detail', { provider: item.name })" :data-test="`cx-open-${item.provider}`" @click="emit('open', item)">
                    <ConnectorTile :provider="item.provider" :name="item.name" :icon="item.icon" />
                    <span class="yc-row__text">
                        <span class="yc-row__name">{{ item.name }}</span>
                        <span class="yc-row__sub">
                            <span>{{ $t(item.custom ? 'Connectors.yours.source_custom' : 'Connectors.yours.source_builtin') }}</span>
                            <template v-if="item.detail"><span aria-hidden="true">·</span><span class="yc-row__detail" data-test="cx-account">{{ item.detail }}</span></template>
                        </span>
                    </span>
                </button>
                <span v-if="item.attention" class="yc-row__status" :data-test="`cx-status-${item.provider}`">
                    <span class="ah-dot ah-dot--warn" aria-hidden="true"></span>{{ statusLabel(t, te, item.status) }}
                </span>
                <button
                    v-if="item.attention"
                    type="button"
                    class="ah-btn ah-btn--primary ah-btn--sm"
                    :disabled="busyKey === item.key"
                    :data-test="`cx-reconnect-${item.provider}`"
                    @click="emit('reconnect', item)"
                >{{ busyKey === item.key ? $t('Connectors.conn.connecting') : $t('Connectors.conn.reconnect') }}</button>
                <div class="yc-row__more" @keydown.esc.stop="closeMenu" @focusout="onMenuBlur">
                    <button
                        :ref="(el) => keepButton(item.key, el)"
                        type="button"
                        class="ah-btn ah-btn--ghost ah-btn--sm yc-row__more-btn"
                        aria-haspopup="menu"
                        :aria-expanded="menuFor === item.key ? 'true' : 'false'"
                        :aria-label="$t('Connectors.yours.more_named', { provider: item.name })"
                        :data-test="`yc-more-${item.provider}`"
                        @click="menuFor = menuFor === item.key ? '' : item.key"
                    >
                        <ShellIcon name="more" :size="16" />
                    </button>
                    <div v-if="menuFor === item.key" class="ah-card yc-menu" role="menu">
                        <button type="button" role="menuitem" class="yc-menu__item" :data-test="`yc-refresh-${item.provider}`" @click="refresh(item)">{{ $t('Connectors.page.refresh_tools') }}</button>
                        <hr class="yc-menu__rule" />
                        <button type="button" role="menuitem" class="yc-menu__item" :data-test="`yc-disconnect-${item.provider}`" @click="ask('disconnect', item)">{{ $t('Connectors.conn.disconnect') }}</button>
                        <button v-if="item.mayRemove" type="button" role="menuitem" class="yc-menu__item yc-menu__item--danger" :data-test="`yc-remove-${item.provider}`" @click="ask('remove', item)">{{ $t('Connectors.custom.remove') }}</button>
                    </div>
                </div>
                <p v-if="errors[item.key]" class="ah-field__error yc-row__error" role="alert">{{ errors[item.key] }}</p>
            </li>
        </ul>

        <ConnectorConfirmDialog
            :open="Boolean(asking)"
            :title="asking && asking.kind === 'remove' ? $t('Connectors.custom.remove_title', { name: asking.item.name }) : $t('Connectors.custom.disconnect_title', { name: asking ? asking.item.name : '' })"
            :body="asking && asking.kind === 'remove' ? $t('Connectors.custom.remove_body') : $t('Connectors.custom.disconnect_body', { name: asking ? asking.item.name : '' })"
            :confirm-label="asking && asking.kind === 'remove' ? $t('Connectors.custom.remove') : $t('Connectors.conn.disconnect')"
            :busy-label="asking && asking.kind === 'remove' ? $t('Connectors.custom.removing') : $t('Connectors.conn.disconnecting')"
            :cancel-label="$t('Connectors.conn.cancel')"
            :icon="asking && asking.kind === 'remove' ? 'trash' : 'logout'"
            :busy="Boolean(asking) && working === asking.item.key"
            ok-test="yc-confirm-ok"
            @confirm="confirmAsked"
            @cancel="asking = null"
        />
    </div>
</template>

<script setup>
import { reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import ConnectorTile from "./ConnectorTile.vue";
import ConnectorConfirmDialog from "./ConnectorConfirmDialog.vue";
import { connectorApi } from "./connectorApi";
import { forgetConnectors } from "./connectorCache";
import { statusLabel } from "./connectorLabels";

defineOptions({ name: "YourConnectorsList" });

defineProps({
    items: { type: Array, required: true },
    busyKey: { type: String, default: "" }
});
const emit = defineEmits(["open", "reconnect", "changed"]);

const { t, te } = useI18n();

const notice = ref("");
const errors = reactive({});
const menuFor = ref("");
const asking = ref(null);
const working = ref("");

const buttons = new Map();
const keepButton = (key, el) => {
    if (el) buttons.set(key, el);
    else buttons.delete(key);
};
const closeMenu = () => {
    const key = menuFor.value;
    menuFor.value = "";
    buttons.get(key)?.focus();
};
const onMenuBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) menuFor.value = "";
};

const run = async (item, work, failKey) => {
    working.value = item.key;
    errors[item.key] = "";
    notice.value = "";
    try {
        await work();
        return true;
    } catch (e) {
        errors[item.key] = e?.response?.data?.statusText || e.message || t(failKey);
        return false;
    } finally {
        working.value = "";
    }
};

const refresh = async (item) => {
    closeMenu();
    if (await run(item, () => connectorApi.connectionTools(item.connectionId, true), "Connectors.yours.refresh_failed")) {
        notice.value = t("Connectors.page.tools_refreshed");
    }
};

const ask = (kind, item) => {
    menuFor.value = "";
    asking.value = { kind, item };
};

const removeServer = async (serverId) => {
    const res = await apiRequest("delete", `${env.CONNECTORS}/servers/${serverId}`);
    if (!res?.data?.status) throw new Error(res?.data?.statusText || "");
};

const confirmAsked = async () => {
    const { kind, item } = asking.value;
    const done = kind === "remove"
        ? await run(item, () => removeServer(item.serverId), "Connectors.custom.remove_failed")
        : await run(item, () => connectorApi.disconnect(item.connectionId), "Connectors.conn.disconnect_failed");
    asking.value = null;
    if (!done) return;
    forgetConnectors();
    notice.value = kind === "remove" ? t("Connectors.yours.removed", { provider: item.name }) : t("Connectors.screen.disconnected", { provider: item.name });
    emit("changed");
};
</script>

<style scoped>
.yc { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.yc__notice { margin: 0; padding: 10px 14px; border-radius: var(--r-card); background: var(--surface); border: 1px solid var(--hairline); font: var(--text-body); color: var(--ink); }
.yc__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.yc-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 12px 4px; border-top: 1px solid var(--hairline); }
.yc-row:first-child { border-top: 0; }
.yc-row--attention { background: var(--warn-bg); padding-left: 10px; padding-right: 10px; border-radius: var(--r-card); }
.yc-row__open { flex: 1 1 240px; min-width: 0; display: flex; align-items: center; gap: 14px; padding: 0; border: 0; background: transparent; text-align: left; cursor: pointer; color: var(--ink); border-radius: var(--r-input); }
.yc-row__open:hover .yc-row__name { text-decoration: underline; }
.yc-row__open:focus-visible { outline: none; box-shadow: var(--focus); }
.yc-row__text { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.yc-row__name { font: 600 14px/1.3 var(--font-ui); color: var(--ink); }
.yc-row__sub { display: flex; flex-wrap: wrap; gap: 0 6px; font: var(--text-small); color: var(--ink-2); }
.yc-row__detail { overflow-wrap: anywhere; }
.yc-row__status { display: inline-flex; align-items: center; gap: 6px; font: var(--text-small); color: var(--ink); }
.yc-row__more { position: relative; flex: none; }
.yc-row__more-btn { min-width: 32px; justify-content: center; }
.yc-row__error { width: 100%; margin: 0; }
.yc-menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 20; display: flex; flex-direction: column; min-width: 200px; padding: 6px; }
.yc-menu__item { padding: 8px 10px; border: 0; background: transparent; text-align: left; font: var(--text-body); color: var(--ink); cursor: pointer; border-radius: var(--r-input); white-space: nowrap; }
.yc-menu__item:hover { background: var(--surface-hover); }
.yc-menu__item:focus-visible { outline: none; box-shadow: var(--focus); }
.yc-menu__item--danger { color: var(--danger-ink); }
.yc-menu__rule { width: 100%; margin: 4px 0; border: 0; border-top: 1px solid var(--hairline); }
@media (max-width: 640px) {
    .yc-row .ah-btn { min-height: 40px; }
}
</style>
