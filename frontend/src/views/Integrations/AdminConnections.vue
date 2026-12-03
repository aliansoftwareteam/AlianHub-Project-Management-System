<template>
    <section v-if="privileged" class="ah-card ac" data-test="admin-connections" aria-labelledby="admin-connections-title">
        <div id="admin-connections-title" class="ac__title">{{ $t('Connectors.conn.admin_title') }}</div>
        <p class="ah-small ac__lead">{{ $t('Connectors.conn.admin_lead') }}</p>

        <p v-if="loadError" class="ah-field__error" data-test="ac-load-error">{{ loadError }}</p>
        <p v-else-if="!rows.length && !loading" class="ah-small" data-test="ac-empty">{{ $t('Connectors.conn.admin_empty') }}</p>

        <div v-else class="ac__table" role="table" :aria-label="$t('Connectors.conn.admin_title')">
            <div class="ac__head" role="row">
                <span role="columnheader">{{ $t('Connectors.conn.col_app') }}</span>
                <span role="columnheader">{{ $t('Connectors.conn.col_access') }}</span>
                <span role="columnheader">{{ $t('Connectors.conn.col_status') }}</span>
                <span role="columnheader">{{ $t('Connectors.conn.col_used') }}</span>
                <span role="columnheader" class="ac__end-col"></span>
            </div>
            <div v-for="group in groups" :key="group.userId" class="ac__group" role="rowgroup" :data-test="`ac-member-${group.userId}`">
                <div class="ac__member-row" role="row">
                    <span role="rowheader" class="ac__member">{{ group.name }}</span>
                    <span class="ah-small ac__count">{{ $t('Connectors.conn.admin_count', group.rows.length) }}</span>
                </div>
                <div v-for="row in group.rows" :key="row.connectionId" class="ac__row" role="row" :data-test="`ac-row-${row.connectionId}`">
                    <span role="cell" class="ac__app">
                        <ConnectorTile :provider="row.provider" :name="appName(row)" :icon="row.icon || ''" />
                        <span class="ac__app-text">
                            <span class="ac__app-name">{{ appName(row) }}</span>
                            <span v-if="row.custom" class="ah-small ac__app-kind">{{ $t('Connectors.conn.custom_app') }}</span>
                        </span>
                    </span>
                    <span role="cell" class="ac__products">
                        <span v-if="row.products.length && !row.custom" class="ac__chips">
                            <span v-for="product in row.products" :key="product" class="ah-chip">{{ productName(product) }}</span>
                        </span>
                        <details v-if="shownScopes(row).length" class="ac__scopes">
                            <summary class="ah-small">{{ $t('Connectors.conn.scopes_count', shownScopes(row).length) }}</summary>
                            <ul class="ac__scope-list">
                                <li v-for="scope in shownScopes(row)" :key="scope" class="ah-small" :title="scope">{{ shortScope(scope) }}</li>
                            </ul>
                        </details>
                        <span v-if="!(row.products.length && !row.custom) && !shownScopes(row).length" class="ah-small">—</span>
                    </span>
                    <span role="cell" class="ac__status">
                        <span class="ah-dot" :class="row.status === 'connected' ? 'ah-dot--ok' : 'ah-dot--warn'"></span>
                        {{ status(row.status) }}
                    </span>
                    <span role="cell" class="ah-small ac__used">{{ row.lastUsedAt ? date(row.lastUsedAt) : $t('Connectors.conn.never_used') }}</span>
                    <span role="cell" class="ac__end-col">
                        <button
                            type="button"
                            class="ah-btn ah-btn--ghost ah-btn--sm ac__danger"
                            :disabled="busy === row.connectionId"
                            :data-test="`ac-end-${row.connectionId}`"
                            @click="end(row)"
                        >{{ busy === row.connectionId ? $t('Connectors.conn.ending') : $t('Connectors.conn.end') }}</button>
                    </span>
                    <span v-if="errors[row.connectionId]" role="cell" class="ah-field__error ac__row-error" :data-test="`ac-error-${row.connectionId}`">{{ errors[row.connectionId] }}</span>
                </div>
            </div>
        </div>

        <ConnectorConfirmDialog
            :open="Boolean(ending)"
            :title="ending ? $t('Connectors.conn.end_title', { member: memberName(ending.userId), provider: appName(ending) }) : ''"
            :body="$t('Connectors.conn.end_body')"
            :confirm-label="$t('Connectors.conn.end')"
            :busy-label="$t('Connectors.conn.ending')"
            :cancel-label="$t('Connectors.conn.cancel')"
            :busy="Boolean(ending) && busy === ending.connectionId"
            ok-test="ac-end-confirm"
            @confirm="endConfirmed"
            @cancel="ending = null"
        />
    </section>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useStore } from "vuex";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import { isOwnerOrAdmin } from "@/utils/roles";
import { membersOnly } from "@/views/Workflows/approvalOwners";
import { providerLabel, productLabel, statusLabel, formatDate } from "./connectorLabels";
import ConnectorConfirmDialog from "./ConnectorConfirmDialog.vue";
import ConnectorTile from "./ConnectorTile.vue";
import { forgetConnectors } from "./connectorCache";
import { isLoaded, keptRef, markLoaded } from "./workspaceCache";

defineOptions({ name: "AdminConnections" });

const { t, te } = useI18n();
const { getters } = useStore();

const rows = keptRef("members", []);
const errors = reactive({});
const busy = ref("");
const loading = ref(false);
const loadError = ref("");

const privileged = computed(() => isOwnerOrAdmin(Number(getters["settings/companyUserDetail"]?.roleType)));
const members = computed(() => {
    const map = {};
    membersOnly(getters["users/users"], getters["settings/companyUsers"]).forEach((user) => { map[String(user._id)] = user.Employee_Name; });
    return map;
});

const appName = (row) => (row.custom && row.name ? row.name : providerLabel(t, te, row.provider));
const productName = (product) => productLabel(t, te, product);
const status = (value) => statusLabel(t, te, value);
const date = (value) => formatDate(value);
const memberName = (userId) => members.value[String(userId)] || t("Connectors.conn.former_member");

// A Google scope is a whole address; its last part says what it grants. A custom app's "default" says nothing.
const shortScope = (scope) => String(scope).replace(/^https?:\/\/[^/]+\/(auth\/)?/, "");
const shownScopes = (row) => (row.scopes || []).filter((scope) => scope && scope !== "default");

const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: "base" });
const groups = computed(() => {
    const found = new Map();
    rows.value.forEach((row) => {
        const userId = String(row.userId);
        if (!found.has(userId)) found.set(userId, { userId, name: memberName(userId), rows: [] });
        found.get(userId).rows.push(row);
    });
    const list = [...found.values()];
    list.forEach((group) => group.rows.sort((a, b) => byName(appName(a), appName(b))));
    return list.sort((a, b) => byName(a.name, b.name));
});

const load = async () => {
    loading.value = true;
    loadError.value = "";
    try {
        const res = await apiRequest("get", `${env.CONNECTORS}/members`);
        if (!res?.data?.status) { loadError.value = res?.data?.statusText || t("Connectors.conn.admin_load_failed"); return; }
        rows.value = res.data.data?.connections || [];
        markLoaded("members");
    } catch (e) {
        loadError.value = e?.response?.data?.statusText || t("Connectors.conn.admin_load_failed");
    } finally {
        loading.value = false;
    }
};

const ending = ref(null);
const end = (row) => {
    ending.value = row;
};
const endConfirmed = async () => {
    const row = ending.value;
    busy.value = row.connectionId;
    errors[row.connectionId] = "";
    try {
        const res = await apiRequest("delete", `${env.CONNECTORS}/connections/${row.connectionId}`);
        if (!res?.data?.status) { errors[row.connectionId] = res?.data?.statusText || t("Connectors.conn.end_failed"); return; }
        forgetConnectors();
        await load();
    } catch (e) {
        errors[row.connectionId] = e?.response?.data?.statusText || t("Connectors.conn.end_failed");
    } finally {
        busy.value = "";
        ending.value = null;
    }
};

// After a reload the seat arrives once the screen is up, so the members' connections are read when it does.
watch(privileged, (isPrivileged) => { if (isPrivileged && !isLoaded("members")) load(); }, { immediate: true });
</script>

<style scoped>
.ac { padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; max-width: 900px; margin-bottom: 14px; background: var(--surface); }
.ac__title { font: 600 13px/1.2 var(--font-ui); color: var(--ink); }
.ac__lead { margin: 0; color: var(--ink-2); }
.ac__table { display: flex; flex-direction: column; }
.ac__head, .ac__row { display: grid; grid-template-columns: minmax(160px, 1.4fr) 1.6fr 0.9fr 1fr auto; gap: 8px 12px; align-items: center; }
.ac__head { padding: 6px 0 6px 8px; border-bottom: 1px solid var(--hairline); font: 600 12px/1.3 var(--font-ui); color: var(--ink-label); }
.ac__group { display: flex; flex-direction: column; border-bottom: 1px solid var(--hairline); padding-bottom: 4px; }
.ac__member-row { display: flex; align-items: baseline; gap: 8px; padding: 12px 0 4px; }
.ac__member { font: 600 13px/1.3 var(--font-ui); color: var(--ink); overflow-wrap: anywhere; }
.ac__count { color: var(--ink-2); }
.ac__row { padding: 8px 0 8px 8px; border-radius: var(--r-card); }
.ac__row:hover { background: var(--surface-2, var(--surface)); }
.ac__app { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
.ac__app-text { display: flex; flex-direction: column; min-width: 0; }
.ac__app-name { color: var(--ink); overflow-wrap: anywhere; }
.ac__app-kind { color: var(--ink-2); }
.ac__products { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ac__chips { display: flex; flex-wrap: wrap; gap: 4px; }
.ac__scopes summary { cursor: pointer; color: var(--ink-2); width: fit-content; }
.ac__scope-list { margin: 4px 0 0; padding-left: 16px; color: var(--ink-2); }
.ac__scope-list li { overflow-wrap: anywhere; }
.ac__status { display: inline-flex; align-items: center; gap: 6px; color: var(--ink); }
.ac__used { color: var(--ink-2); }
.ac__end-col { justify-self: end; }
.ac__danger { color: var(--danger-ink, var(--ink)); }
.ac__row-error { grid-column: 1 / -1; }
@media (max-width: 767px) {
    .ac__head { display: none; }
    .ac__row { grid-template-columns: 1fr; gap: 4px; padding-left: 0; }
    .ac__end-col { justify-self: start; }
}
</style>
