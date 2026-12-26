<template>
    <div class="ah-page ai-page cp" data-test="cx-page">
        <AiSidebar />
        <div class="ai-page__main">
            <div class="ah-toolbar">
                <router-link class="cp__back" :to="{ name: CUSTOMIZE_ROUTE, params: { cid: route.params.cid } }" data-test="cx-page-back">
                    <span aria-hidden="true">←</span> {{ $t('Connectors.screen.connectors_title') }}
                </router-link>
            </div>

            <div class="cp__body ah-scroll">
                <p v-if="loading" class="cp__state" role="status" data-test="cx-page-loading"><span class="ah-spin" aria-hidden="true"></span>{{ $t('Connectors.screen.loading') }}</p>
                <div v-else-if="loadError" class="ah-empty cp__state cp__state--error" data-test="cx-page-load-error">
                    <p class="cp__state-text" role="alert">{{ loadError }}</p>
                    <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="cx-page-retry" @click="load()">{{ $t('Connectors.detail.try_again') }}</button>
                </div>

                <template v-else-if="detail">
                    <header class="cp__head">
                        <ConnectorTile :provider="detail.provider" :name="name" :icon="detail.icon" size="lg" />
                        <div class="cp__id">
                            <h1 class="ah-h2 cp__title" data-test="cx-page-name">{{ name }}</h1>
                            <p class="cp__line">{{ sourceName }} · {{ line }}</p>
                        </div>
                        <div class="cp__actions">
                            <template v-if="connected">
                                <span v-if="!attention && !confirming" class="ah-chip cp__added" data-test="cx-page-added">
                                    <ShellIcon name="check" :size="14" />{{ $t('Connectors.conn.status_connected') }}
                                </span>
                                <button v-if="attention" type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy === 'connect'" data-test="cx-page-reconnect" @click="reconnect">{{ $t('Connectors.conn.reconnect') }}</button>
                            </template>

                            <ConnectorConfirmDialog
                                :open="confirming"
                                :title="$t('Connectors.custom.disconnect_title', { name })"
                                :body="$t(signsInNone ? 'Connectors.custom.disconnect_body_open' : 'Connectors.custom.disconnect_body', { name })"
                                :confirm-label="$t('Connectors.conn.disconnect')"
                                :busy-label="$t('Connectors.conn.disconnecting')"
                                :cancel-label="$t('Connectors.conn.cancel')"
                                :busy="busy === 'disconnect'"
                                ok-test="cx-page-disconnect-confirm"
                                @confirm="disconnect"
                                @cancel="confirming = false"
                            />
                            <ConnectorConfirmDialog
                                :open="removing"
                                :title="$t('Connectors.custom.remove_title', { name })"
                                :body="$t('Connectors.custom.remove_body')"
                                :confirm-label="$t('Connectors.custom.remove')"
                                :busy-label="$t('Connectors.custom.removing')"
                                :cancel-label="$t('Connectors.conn.cancel')"
                                icon="trash"
                                :busy="busy === 'remove'"
                                ok-test="cx-page-remove-confirm"
                                @confirm="removeMine"
                                @cancel="removing = false"
                            />

                            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="$t('Connectors.page.share')" :title="$t('Connectors.page.share')" data-test="cx-page-share" @click="share">
                                <ShellIcon name="upload" :size="16" />
                            </button>

                            <div v-if="connected" class="cp__more" @keydown.esc.stop="closeMenu" @focusout="onMenuBlur">
                                <button ref="menuButton" type="button" class="ah-btn ah-btn--ghost ah-btn--sm" aria-haspopup="menu" :aria-expanded="menuOpen ? 'true' : 'false'" :aria-label="$t('Connectors.page.more')" data-test="cx-page-more" @click="menuOpen = !menuOpen">
                                    <ShellIcon name="more" :size="16" />
                                </button>
                                <div v-if="menuOpen" class="ah-card cp__menu" role="menu">
                                    <button type="button" role="menuitem" class="cp__item" data-test="cx-page-refresh" @click="refreshTools">{{ $t('Connectors.page.refresh_tools') }}</button>
                                    <hr class="cp__rule" />
                                    <button type="button" role="menuitem" class="cp__item" data-test="cx-page-disconnect" @click="askDisconnect">{{ $t('Connectors.conn.disconnect') }}</button>
                                    <button v-if="detail.custom" type="button" role="menuitem" class="cp__item cp__item--danger" data-test="cx-page-remove" @click="askRemove">{{ $t('Connectors.custom.remove') }}</button>
                                </div>
                            </div>
                            <template v-else-if="!whyNote">
                                <button v-if="connectState === 'request'" type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy === 'request'" data-test="cx-page-request" @click="requestConnect">{{ $t('Connectors.policy.request') }}</button>
                                <button v-else type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy === 'connect'" data-test="cx-page-add" @click="connect">
                                    {{ busy === 'connect' ? $t('Connectors.conn.connecting') : $t('Connectors.page.add') }}
                                </button>
                            </template>
                        </div>
                    </header>

                    <p v-if="whyNote" class="cp__why" :data-test="whyNote.test"><ShellIcon name="info" :size="14" /><span>{{ whyNote.text }}</span></p>
                    <p v-if="notice" class="cp__notice" role="status" data-test="cx-page-notice">{{ notice }}</p>
                    <p v-if="error" class="ah-field__error" role="alert" data-test="cx-page-error">{{ error }}</p>

                    <div class="cp__tabs" role="tablist" :aria-label="$t('Connectors.page.tabs_label')">
                        <button
                            v-for="key in TABS"
                            :id="`${uid}-tab-${key}`"
                            :key="key"
                            ref="tabButtons"
                            type="button"
                            role="tab"
                            class="cp__tab"
                            :class="{ 'is-active': tab === key }"
                            :aria-selected="tab === key ? 'true' : 'false'"
                            :aria-controls="`${uid}-panel`"
                            :tabindex="tab === key ? 0 : -1"
                            :data-test="`cx-page-tab-${key}`"
                            @click="tab = key"
                            @keydown.left.prevent="step(-1)"
                            @keydown.right.prevent="step(1)"
                        >{{ $t(`Connectors.page.tab_${key}`) }}</button>
                    </div>

                    <div :id="`${uid}-panel`" role="tabpanel" class="cp__panel" :aria-labelledby="`${uid}-tab-${tab}`">
                        <ConnectorOverview v-if="tab === 'overview'" :key="detail.provider" :detail="detail" :name="name" :about="about" :source-name="sourceName" :state="toolsState">
                            <template #products>
                                <fieldset v-if="editsProducts" class="cp__products">
                                    <legend class="ah-label">{{ $t('Connectors.conn.products_label') }}</legend>
                                    <label v-for="product in detail.products" :key="product" class="cp__product">
                                        <input type="checkbox" class="ah-check" :checked="picked.includes(product)" :disabled="busy === 'products'" :data-test="`cx-page-product-${product}`" @change="toggleProduct(product)" />
                                        <span>{{ productLabel(t, te, product) }}</span>
                                    </label>
                                    <p class="ah-field__hint cp__hint">{{ $t('Connectors.detail.products_hint', { provider: name }) }}</p>
                                    <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" :disabled="busy === 'products' || !productsChanged || !picked.length" data-test="cx-page-products-save" @click="saveProducts">
                                        {{ busy === 'products' ? $t('Connectors.conn.connecting') : $t('Connectors.conn.save_products') }}
                                    </button>
                                </fieldset>
                            </template>
                        </ConnectorOverview>
                        <ConnectorTools v-else :key="detail.provider" :name="name" :state="toolsState" :connected="connected" :tools-from="detail.toolsFrom" />
                    </div>
                </template>
            </div>
        </div>

        <ConnectorSignIn v-if="signingIn" :row="signingIn" :name="name" @close="signingIn = null" @connected="onTokenConnected" />
    </div>
</template>

<script setup>
import { computed, nextTick, reactive, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { useStore } from "vuex";
import AiSidebar from "@/views/Ai/AiSidebar.vue";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import { CUSTOMIZE_ROUTE } from "@/router/ai/customize";
import { isOwnerOrAdmin } from "@/utils/roles";
import ConnectorTile from "./ConnectorTile.vue";
import ConnectorSignIn from "./ConnectorSignIn.vue";
import ConnectorTools from "./ConnectorTools.vue";
import ConnectorOverview from "./ConnectorOverview.vue";
import ConnectorConfirmDialog from "./ConnectorConfirmDialog.vue";
import { useConnectorTools } from "./useConnectorTools";
import { keepDetail, keptDetail } from "./connectorCache";
import { connectorApi, goToConsent, rememberReturn } from "./connectorApi";
import { productLabel, providerLabel } from "./connectorLabels";
import { asksBeforeConnect, connectStateOf, needsAttention, takesOauth } from "./connectorCatalog";

defineOptions({ name: "ConnectorPage" });

const TABS = Object.freeze(["overview", "permissions"]);

const { t, te } = useI18n();
const route = useRoute();
const router = useRouter();
const { getters } = useStore();
const uid = `cp-${useId()}`;

const detail = ref(null);
const loading = ref(true);
const loadError = ref("");
const notice = ref("");
const error = ref("");
const busy = ref("");
const confirming = ref(false);
const signingIn = ref(null);
const picked = ref([]);
const tab = ref(TABS[0]);
const tabButtons = ref([]);
const menuOpen = ref(false);
const menuButton = ref(null);
const removing = ref(false);

const privileged = computed(() => isOwnerOrAdmin(Number(getters["settings/companyUserDetail"]?.roleType)));
const provider = computed(() => String(route.params.provider || ""));
const name = computed(() => (detail.value.custom ? detail.value.name : providerLabel(t, te, detail.value.provider)));
const connected = computed(() => Boolean(detail.value.connection.connected));
const row = computed(() => ({
    provider: detail.value.provider,
    products: detail.value.products,
    signIn: detail.value.signIn,
    vars: detail.value.vars || [],
    connection: connected.value ? detail.value.connection : null
}));
const attention = computed(() => needsAttention(row.value));
const connectState = computed(() => connectStateOf(detail.value.allowed));
const whyNote = computed(() => {
    if (connected.value) return null;
    if (detail.value.awaitingApproval) return { test: "cx-page-awaiting", text: t("Connectors.custom.awaiting_approval") };
    if (!detail.value.offered) return { test: "cx-page-setup", text: t(privileged.value ? "Connectors.screen.setup_admin" : "Connectors.screen.setup_member", { provider: name.value }) };
    if (connectState.value === "blocked") return { test: "cx-page-blocked", text: t("Connectors.policy.not_allowed") };
    if (connectState.value === "requested") return { test: "cx-page-requested", text: t("Connectors.policy.request_sent") };
    return null;
});
const sourceName = computed(() => t(detail.value.custom ? "Connectors.page.source_custom" : "Connectors.page.source_builtin"));

const catalogText = (suffix, fallback) => {
    const key = `Connectors.catalog.${detail.value.provider}_${suffix}`;
    return te(key) ? t(key) : t(fallback, { provider: name.value });
};
const line = computed(() => catalogText("line", "Connectors.catalog.default_line"));
const about = computed(() => toolsState.overview || catalogText("about", detail.value.custom ? "Connectors.page.custom_about" : "Connectors.page.default_about"));

const toolsConnectionId = computed(() => (detail.value && connected.value ? detail.value.connection.connectionId : ""));
const toolsState = reactive(useConnectorTools(toolsConnectionId, computed(() => detail.value?.tools || [])));
watch(() => toolsState.saved, (saved) => {
    if (!saved) return;
    notice.value = "";
    error.value = "";
});

const closeMenu = () => {
    menuOpen.value = false;
    menuButton.value?.focus();
};
const onMenuBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) menuOpen.value = false;
};
const askRemove = () => {
    menuOpen.value = false;
    confirming.value = false;
    removing.value = true;
};
// Ends only this person's connection; the app stays added for everyone else.
const removeMine = async () => {
    busy.value = "remove";
    error.value = "";
    try {
        await connectorApi.disconnect(detail.value.connection.connectionId);
        router.push({ name: CUSTOMIZE_ROUTE, params: { cid: route.params.cid } });
    } catch (e) {
        error.value = e.message || t("Connectors.conn.disconnect_failed");
    } finally {
        busy.value = "";
    }
};
const askDisconnect = () => {
    menuOpen.value = false;
    removing.value = false;
    confirming.value = true;
};
const refreshTools = async () => {
    closeMenu();
    notice.value = "";
    error.value = "";
    await load({ quiet: true });
    await toolsState.load({ fresh: true });
    if (!loadError.value && !toolsState.loadError) notice.value = t("Connectors.page.tools_refreshed");
};
const share = async () => {
    notice.value = "";
    error.value = "";
    try {
        await navigator.clipboard.writeText(window.location.href);
        notice.value = t("Connectors.page.link_copied");
    } catch (e) {
        error.value = t("Connectors.page.link_failed");
    }
};

const step = async (by) => {
    const next = (TABS.indexOf(tab.value) + by + TABS.length) % TABS.length;
    tab.value = TABS[next];
    await nextTick();
    tabButtons.value[next]?.focus();
};

const signsInNone = computed(() => detail.value?.connection?.signIn === "no_sign_in");
const editsProducts = computed(() => connected.value && !detail.value.custom && detail.value.products.length > 1
    && detail.value.connection.signIn !== "personal_token" && takesOauth(detail.value));
const productsChanged = computed(() => {
    const held = detail.value.connection.products || [];
    return picked.value.length !== held.length || picked.value.some((product) => !held.includes(product));
});

const load = async ({ quiet = false } = {}) => {
    const asked = provider.value;
    if (!quiet) loading.value = true;
    loadError.value = "";
    try {
        const out = await connectorApi.detail(asked);
        if (asked !== provider.value) return;
        detail.value = out;
        keepDetail(asked, out);
        picked.value = [...(out.connection.products || [])];
    } catch (e) {
        if (asked !== provider.value) return;
        detail.value = null;
        loadError.value = e.message || t("Connectors.page.load_failed");
    } finally {
        if (asked === provider.value) loading.value = false;
    }
};

const startOauth = async (products) => {
    busy.value = "connect";
    error.value = "";
    try {
        const out = await connectorApi.connect(detail.value.provider, detail.value.custom ? [] : products);
        if (!out?.url) throw new Error("");
        rememberReturn(detail.value.provider);
        if (goToConsent(out.url, detail.value.provider)) busy.value = "";
    } catch (e) {
        error.value = e.message || t("Connectors.conn.connect_failed");
        busy.value = "";
    }
};

const signIn = () => {
    rememberReturn(detail.value.provider);
    signingIn.value = row.value;
};

const connect = () => {
    if (asksBeforeConnect(row.value)) signIn();
    else startOauth(detail.value.products);
};

const reconnect = () => {
    const held = detail.value.connection.products;
    if (asksBeforeConnect(row.value) || !takesOauth(row.value)) signIn();
    else startOauth(held && held.length ? held : detail.value.products);
};

const requestConnect = async () => {
    busy.value = "request";
    error.value = "";
    try {
        const out = await connectorApi.requestConnect(detail.value.provider);
        detail.value.allowed = { ...detail.value.allowed, request: out?.request || "pending" };
    } catch (e) {
        error.value = e.message || t("Connectors.policy.request_failed");
    } finally {
        busy.value = "";
    }
};

const onTokenConnected = async () => {
    signingIn.value = null;
    notice.value = t("Connectors.conn.return_ok", { provider: name.value });
    await load({ quiet: true });
};

const disconnect = async () => {
    busy.value = "disconnect";
    error.value = "";
    try {
        await connectorApi.disconnect(detail.value.connection.connectionId);
        notice.value = t("Connectors.screen.disconnected", { provider: name.value });
        confirming.value = false;
        await load({ quiet: true });
    } catch (e) {
        error.value = e.message || t("Connectors.conn.disconnect_failed");
    } finally {
        busy.value = "";
    }
};

const toggleProduct = (product) => {
    picked.value = picked.value.includes(product) ? picked.value.filter((value) => value !== product) : [...picked.value, product];
};

const saveProducts = async () => {
    busy.value = "products";
    error.value = "";
    try {
        const out = await connectorApi.setProducts(detail.value.connection.connectionId, picked.value);
        if (!out?.url) throw new Error("");
        rememberReturn(detail.value.provider);
        if (goToConsent(out.url, detail.value.provider)) busy.value = "";
    } catch (e) {
        error.value = e.message || t("Connectors.conn.connect_failed");
        busy.value = "";
    }
};

watch(provider, () => {
    if (!provider.value) return;
    tab.value = TABS.includes(route.query?.tab) ? route.query.tab : TABS[0];
    menuOpen.value = false;
    removing.value = false;
    notice.value = "";
    error.value = "";
    busy.value = "";
    confirming.value = false;
    signingIn.value = null;
    const kept = keptDetail(provider.value);
    if (!kept) {
        load();
        return;
    }
    detail.value = kept;
    picked.value = [...(kept.connection.products || [])];
    loadError.value = "";
    loading.value = false;
}, { immediate: true });
</script>

<style scoped>
.cp__back { display: inline-flex; align-items: center; gap: 8px; font: var(--text-body); color: var(--ink-2); text-decoration: none; border-radius: var(--r-input); }
.cp__back:hover { color: var(--ink); }
.cp__back:focus-visible { outline: none; box-shadow: var(--focus); }
.cp__body { flex: 1; min-height: 0; overflow: auto; padding: 20px 24px 32px; display: flex; flex-direction: column; gap: 16px; box-sizing: border-box; }
.cp__head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; max-width: 1080px; }
.cp__id { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.cp__title { overflow-wrap: anywhere; }
.cp__line { margin: 0; font: var(--text-small); color: var(--ink-2); }
.cp__actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; max-width: 100%; }
.cp__state { margin: 0; display: flex; align-items: center; gap: 10px; font: var(--text-body); color: var(--ink-2); max-width: 1080px; box-sizing: border-box; }
.cp__state--error { flex-wrap: wrap; justify-content: space-between; }
.cp__state-text { margin: 0; color: var(--danger-ink); }
.cp__why { margin: 0; display: flex; align-items: flex-start; gap: 8px; padding: 10px 14px; border-radius: var(--r-card); background: var(--surface-2); border: 1px solid var(--hairline); font: var(--text-body); color: var(--ink-2); max-width: 1080px; box-sizing: border-box; }
.cp__why :deep(svg) { flex: none; margin-top: 3px; color: var(--ink-2); }
.cp__notice { margin: 0; padding: 10px 14px; border-radius: var(--r-card); background: var(--surface); border: 1px solid var(--hairline); font: var(--text-body); color: var(--ink); max-width: 1080px; }
.cp__added { gap: 6px; }
.cp__more { position: relative; }
.cp__menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 20; display: flex; flex-direction: column; min-width: 200px; padding: 6px; }
.cp__item { padding: 8px 10px; border: 0; background: transparent; text-align: left; font: var(--text-body); color: var(--ink); cursor: pointer; border-radius: var(--r-input); }
.cp__item:hover { background: var(--surface-hover); }
.cp__item:focus-visible { outline: none; box-shadow: var(--focus); }
.cp__item--danger { color: var(--danger-ink); }
.cp__rule { width: 100%; margin: 4px 0; border: 0; border-top: 1px solid var(--hairline); }
.cp__tabs { display: flex; gap: 24px; border-bottom: 1px solid var(--hairline); max-width: 1080px; }
.cp__tab { padding: 8px 12px 10px; margin-bottom: -1px; border: 0; border-bottom: 2px solid transparent; background: transparent; font: 600 13.5px/1.3 var(--font-ui); color: var(--ink-2); cursor: pointer; }
.cp__tab.is-active { border-bottom-color: var(--ink); color: var(--ink); }
.cp__tab:focus-visible { outline: none; box-shadow: var(--focus); }
.cp__panel { max-width: 1080px; min-width: 0; }
.cp__products { border: 0; margin: 0; padding: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; min-width: 0; }
.cp__products legend { width: 100%; }
.cp__product { display: inline-flex; align-items: center; gap: 8px; min-height: var(--hit-min); font: var(--text-body); color: var(--ink); cursor: pointer; }
.cp__hint { width: 100%; margin: 0; }
@media (max-width: 640px) {
    .cp__body { padding: 12px 16px 24px; }
    .cp__actions { justify-content: flex-start; }
}
</style>
