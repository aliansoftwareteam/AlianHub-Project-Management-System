<template>
    <div class="cx" data-test="cx-connectors">
        <header class="cx__head">
            <div class="cx__intro">
                <h2 class="ah-h2">{{ $t('Connectors.screen.connectors_title') }}</h2>
                <p class="cx__lead">{{ $t('Connectors.screen.connectors_lead') }}</p>
                <p class="cx__lead" data-test="cx-integrations-note">
                    {{ $t('Connectors.screen.integrations_note') }}
                    <router-link :to="{ name: 'IntegrationsHub', params: { cid: route.params.cid } }">{{ $t('Connectors.screen.integrations_link') }}</router-link>
                </p>
            </div>
            <div v-if="mayAddCustom && available && !guest" class="cx__add">
                <button
                    type="button"
                    class="ah-btn ah-btn--secondary ah-btn--sm cx__add-btn"
                    data-test="cx-add-custom"
                    @click="customServers?.startAdd()"
                >
                    <ShellIcon name="plus" :size="14" />{{ $t('Connectors.screen.add_custom') }}
                </button>
            </div>
        </header>

        <p v-if="noticeText" class="cx__notice" role="status" data-test="cx-notice">{{ noticeText }}</p>

        <p v-if="guest" class="ah-empty" data-test="cx-guest">{{ $t('Connectors.screen.guest') }}</p>
        <p v-else-if="!available" class="ah-empty" data-test="cx-off">{{ $t('Connectors.conn.my_empty') }}</p>
        <template v-else-if="available">
            <p v-if="loadError" class="ah-field__error" role="alert" data-test="cx-load-error">{{ loadError }}</p>
            <p v-else-if="loading" class="ah-small" data-test="cx-loading">{{ $t('Connectors.screen.loading') }}</p>

            <template v-else>
                <section class="cx-section" :aria-labelledby="`${uid}-mine`" data-test="cx-mine">
                    <div class="cx-section__head">
                        <h3 :id="`${uid}-mine`" class="cx-yours__title">{{ $t('Connectors.screen.yours_title') }}</h3>
                        <router-link v-if="yours.length" class="cx-yours__all" :to="{ name: YOURS_ROUTE, params: { cid: route.params.cid } }" data-test="cx-show-all">
                            {{ $t('Connectors.yours.show_all') }}<ShellIcon name="arrowRight" :size="16" />
                        </router-link>
                    </div>
                    <p v-if="!yours.length" class="ah-empty" data-test="cx-mine-empty">{{ $t('Connectors.screen.yours_empty') }}</p>
                    <YourConnectorsList
                        v-else
                        :items="yours.slice(0, YOURS_ON_TAB)"
                        :busy-key="busy"
                        @open="openDetail"
                        @reconnect="reconnectItem"
                        @changed="refreshYours"
                        @notice="showNotice"
                    />
                    <router-link v-if="moreText" class="cx-yours__more" :to="{ name: YOURS_ROUTE, params: { cid: route.params.cid } }" data-test="cx-yours-more">{{ moreText }}</router-link>
                    <p v-for="item in yours.slice(0, YOURS_ON_TAB).filter((entry) => errors[entry.provider])" :key="item.key" class="ah-field__error" role="alert">{{ errors[item.provider] }}</p>
                </section>

                <section class="cx-section" :aria-labelledby="`${uid}-browse`" data-test="cx-browse">
                    <div class="cx-section__head">
                        <h3 :id="`${uid}-browse`" class="ah-label">{{ $t('Connectors.screen.browse_title') }}</h3>
                        <div v-if="browseAll.length" class="cx-filters">
                            <label class="cx-search">
                                <span class="ah-sr-only">{{ $t('Connectors.screen.search_label') }}</span>
                                <ShellIcon name="search" :size="14" class="cx-search__icon" />
                                <input v-model="query" type="search" class="ah-input cx-search__input" :placeholder="$t('Connectors.screen.search_placeholder')" data-test="cx-search" />
                            </label>
                            <label class="cx-category">
                                <span class="ah-sr-only">{{ $t('Connectors.screen.category_label') }}</span>
                                <select v-model="category" class="ah-input" data-test="cx-category">
                                    <option :value="ALL_CATEGORIES">{{ $t('Connectors.screen.category_all') }}</option>
                                    <option v-for="group in groups" :key="group.key" :value="group.key">{{ groupName(group.key) }}</option>
                                </select>
                            </label>
                        </div>
                    </div>

                    <p v-if="!browseAll.length" class="ah-empty" data-test="cx-browse-empty">{{ mine.length ? $t('Connectors.screen.browse_all_connected') : $t('Connectors.conn.my_empty') }}</p>
                    <p v-else-if="!shownGroups.length" class="ah-empty" data-test="cx-browse-none">{{ $t('Connectors.screen.browse_no_match') }}</p>
                    <TransitionGroup v-else tag="div" name="cx-fade" class="cx-groups">
                        <section v-for="group in shownGroups" :key="group.key" class="cx-group" :aria-labelledby="`${uid}-group-${group.key}`" :data-test="`cx-group-${group.key}`">
                            <h4 :id="`${uid}-group-${group.key}`" class="cx-group__title">
                                <span>{{ groupName(group.key) }}</span>
                                <span class="cx-group__count">{{ group.rows.length }}</span>
                            </h4>
                            <ul class="cx-grid" role="list">
                                <li v-for="row in group.rows" :key="row.provider" class="cx-card" :class="{ 'cx-card--off': row.unavailable }" :title="row.unavailable ? whyText(row) : null" :data-test="`cx-card-${row.provider}`">
                                    <button type="button" class="cx-card__top" :aria-label="$t('Connectors.screen.open_detail', { provider: name(row.provider) })" :data-test="`cx-open-${row.provider}`" @click="openDetail(row)">
                                        <ConnectorTile :provider="row.provider" :name="name(row.provider)" />
                                        <span class="cx-card__id">
                                            <span class="cx-card__name-row">
                                                <span class="cx-card__name">{{ name(row.provider) }}</span>
                                                <span v-if="row.unavailable" class="ah-chip ah-chip--sm cx-card__tag">{{ $t('Connectors.screen.needs_app') }}</span>
                                            </span>
                                            <span class="cx-card__line">{{ line(row.provider) }}</span>
                                        </span>
                                    </button>
                                    <div class="cx-card__action">
                                        <template v-if="row.unavailable">
                                            <button
                                                v-if="privileged"
                                                type="button"
                                                class="ah-btn ah-btn--secondary ah-btn--sm"
                                                :data-test="`cx-setup-${row.provider}`"
                                                @click="emit('open-workspace', row.provider)"
                                            >{{ $t('Connectors.screen.setup') }}</button>
                                        </template>
                                        <button
                                            v-else-if="connectStateOf(row.allowed) === 'request'"
                                            type="button"
                                            class="ah-btn ah-btn--secondary ah-btn--sm"
                                            :disabled="busy === row.provider"
                                            :aria-label="$t('Connectors.policy.request_named', { provider: name(row.provider) })"
                                            :data-test="`cx-request-${row.provider}`"
                                            @click="requestConnect(row)"
                                        >{{ $t('Connectors.policy.request') }}</button>
                                        <button
                                            v-else-if="connectStateOf(row.allowed) === 'connect'"
                                            type="button"
                                            class="ah-btn ah-btn--secondary ah-btn--sm cx-card__connect"
                                            :disabled="busy === row.provider"
                                            :aria-label="$t('Connectors.screen.connect_named', { provider: name(row.provider) })"
                                            :data-test="`cx-connect-${row.provider}`"
                                            @click="connect(row)"
                                        >
                                            <ShellIcon v-if="busy !== row.provider" name="plus" :size="14" />
                                            <span>{{ busy === row.provider ? $t('Connectors.conn.connecting') : $t('Connectors.conn.connect') }}</span>
                                        </button>
                                    </div>
                                    <p v-if="row.unavailable" class="ah-sr-only" :data-test="`cx-why-${row.provider}`">{{ whyText(row) }}</p>
                                    <p v-else-if="connectStateOf(row.allowed) === 'blocked'" class="ah-small cx-card__why" :data-test="`cx-blocked-${row.provider}`">{{ $t('Connectors.policy.not_allowed') }}</p>
                                    <p v-else-if="connectStateOf(row.allowed) === 'requested'" class="ah-small cx-card__why" :data-test="`cx-requested-${row.provider}`">{{ $t('Connectors.policy.request_sent') }}</p>
                                    <p v-if="errors[row.provider]" class="ah-field__error cx-card__why" role="alert">{{ errors[row.provider] }}</p>
                                </li>
                            </ul>
                        </section>
                    </TransitionGroup>
                </section>
            </template>

            <CustomServers ref="customServers" :own-add="false" @ready="customReady" />
        </template>

        <ConnectorSignIn v-if="signingIn" :row="signingIn" :name="name(signingIn.provider)" @close="signingIn = null" @connected="onTokenConnected" />
    </div>
</template>

<script setup>
import { computed, inject, onActivated, onMounted, reactive, ref, unref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import ConnectorTile from "./ConnectorTile.vue";
import ConnectorSignIn from "./ConnectorSignIn.vue";
import CustomServers from "./CustomServers.vue";
import YourConnectorsList from "./YourConnectorsList.vue";
import { CONNECTOR_ROUTE, YOURS_ROUTE } from "@/router/ai/customize";
import { YOURS_ON_TAB, yourItems } from "./yourConnectors";
import { connectorApi, goToConsent, keepSeen, seenOf, takeReturn } from "./connectorApi";
import { isCustomProvider, providerLabel } from "./connectorLabels";
import {
    ALL_CATEGORIES, asksBeforeConnect, connectorRows, connectStateOf, filterBrowse, groupBrowse, sortMine, takesOauth
} from "./connectorCatalog";

defineOptions({ name: "ConnectorsTab" });

const props = defineProps({
    available: { type: Boolean, default: false },
    guest: { type: Boolean, default: false },
    privileged: { type: Boolean, default: false }
});
const emit = defineEmits(["open-workspace"]);

const { t, te, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const uid = `cx-${useId()}`;

const loading = ref(true);
const loadError = ref("");
const notice = ref("");
const rows = ref({ mine: [], browse: [], unavailable: [] });
const errors = reactive({});
const busy = ref("");
const query = ref("");
const category = ref(ALL_CATEGORIES);
const signingIn = ref(null);
const customServers = ref(null);
const mayAddCustom = ref(false);

const customNames = ref({});
const customList = ref([]);
const name = (provider) => customNames.value[provider] || providerLabel(t, te, provider);
const customReady = (ready) => {
    mayAddCustom.value = ready.mayAdd;
    customNames.value = ready.names || {};
    customList.value = ready.servers || [];
    keepSeen("servers", seenKey(), { servers: customList.value, mayAdd: ready.mayAdd });
};

/* Said by key, so a custom app's name, which arrives with the custom apps' list, replaces "Custom app" once known. */
const said = ref(null);
const showNotice = (text) => {
    said.value = null;
    notice.value = text;
};
const tell = (key, provider) => {
    notice.value = "";
    said.value = { key, provider };
};
const noticeText = computed(() => {
    if (!said.value) return notice.value;
    const { key, provider } = said.value;
    const named = isCustomProvider(provider) && customNames.value[provider];
    return named && key === "Connectors.conn.return_ok" ? t("Connectors.conn.return_ok_custom", { provider: named }) : t(key, { provider: name(provider) });
});
const line = (provider) => {
    const key = `Connectors.catalog.${provider}_line`;
    return te(key) ? t(key) : t("Connectors.catalog.default_line", { provider: name(provider) });
};
const groupName = (key) => t(`Connectors.catalog.group_${key}`);
const whyText = (row) => t(props.privileged ? "Connectors.screen.setup_admin" : "Connectors.screen.setup_member", { provider: name(row.provider) });

const mine = computed(() => sortMine(rows.value.mine, name));
const yours = computed(() => yourItems({ mine: mine.value, servers: customList.value, nameOf: name }));
const MORE_NAMED = 3;
const moreText = computed(() => {
    const hidden = yours.value.slice(YOURS_ON_TAB);
    if (!hidden.length) return "";
    const named = hidden.slice(0, MORE_NAMED).map((item) => item.name);
    const rest = hidden.length - MORE_NAMED;
    if (rest <= 0) return new Intl.ListFormat(locale.value, { type: "conjunction" }).format(named);
    return t("Connectors.yours.more_line", { names: new Intl.ListFormat(locale.value, { type: "unit" }).format(named), n: rest }, rest);
});
const browseAll = computed(() => [...rows.value.browse, ...rows.value.unavailable.map((row) => ({ ...row, unavailable: true }))]);
const groups = computed(() => groupBrowse(browseAll.value, name));
const shownGroups = computed(() => groups.value
    .filter((group) => category.value === ALL_CATEGORIES || group.key === category.value)
    .map((group) => ({ ...group, rows: filterBrowse(group.rows, { query: query.value }, (row) => [name(row.provider), line(row.provider), groupName(group.key)]) }))
    .filter((group) => group.rows.length));

const userId = inject("$userId", "");
const seenKey = () => `${route.params.cid}:${unref(userId)}`;
const hasRows = () => rows.value.mine.length + rows.value.browse.length + rows.value.unavailable.length > 0;

/* A quiet read keeps what is on screen and swaps in the fresh list when it arrives: no loading line, and a failure
 * is told only when there is nothing on screen to fall back on. */
const load = async ({ quiet = false } = {}) => {
    if (!quiet) loading.value = true;
    loadError.value = "";
    try {
        const list = await connectorApi.list();
        keepSeen("list", seenKey(), list);
        rows.value = connectorRows(list);
    } catch (e) {
        if (!quiet || !hasRows()) loadError.value = e.message || t("Connectors.conn.load_failed");
    } finally {
        loading.value = false;
    }
};

const pageOf = (provider) => ({ name: CONNECTOR_ROUTE, params: { cid: route.params.cid, provider } });
const openDetail = (row) => router.push(pageOf(row.provider));

const startOauth = async (row, products) => {
    busy.value = row.provider;
    errors[row.provider] = "";
    try {
        const out = await connectorApi.connect(row.provider, products);
        if (!out?.url) throw new Error("");
        if (goToConsent(out.url, row.provider)) busy.value = "";
    } catch (e) {
        errors[row.provider] = e.message || t("Connectors.conn.connect_failed");
        busy.value = "";
    }
};

const requestConnect = async (row) => {
    busy.value = row.provider;
    errors[row.provider] = "";
    try {
        const out = await connectorApi.requestConnect(row.provider);
        row.allowed = { ...(row.allowed || {}), request: out?.request || "pending" };
    } catch (e) {
        errors[row.provider] = e.message || t("Connectors.policy.request_failed");
    } finally {
        busy.value = "";
    }
};

const connect = (row) => {
    if (asksBeforeConnect(row)) signingIn.value = row;
    else startOauth(row, row.products);
};

const reconnect = (row) => {
    const held = row.connection && row.connection.products && row.connection.products.length ? row.connection.products : row.products;
    if (asksBeforeConnect(row) || !takesOauth(row)) signingIn.value = row;
    else startOauth(row, held);
};

const reconnectItem = (item) => {
    if (item.custom) openDetail(item);
    else reconnect(item.row);
};

const refreshYours = async () => {
    await load({ quiet: true });
    customServers.value?.reload();
};

const onTokenConnected = async () => {
    const provider = signingIn.value && signingIn.value.provider;
    takeReturn();
    signingIn.value = null;
    tell("Connectors.conn.return_ok", provider);
    await load();
};

/* The provider sends the browser back with a state and code (or an error) in the address, which no server sees;
 * they are read once and taken out. The old Google Calendar card reads its own. */
const RETURN_KEYS = ["connector", "state", "code", "result", "reason"];
const clearReturn = () => {
    const left = { ...route.query };
    RETURN_KEYS.forEach((key) => delete left[key]);
    return router.replace({ query: left });
};

/* Microsoft answers access_denied both when the person declines and when their organisation lets only an admin
 * approve apps, so the message names the admin route rather than guess which it was. */
const CONSENT_REFUSED = ["access_denied", "consent_required"];

const handleReturn = async () => {
    const { connector, state, code, result, reason } = route.query || {};
    if (!connector) return;
    signingIn.value = null;
    const provider = String(connector);
    const startedOnPage = takeReturn() === provider;
    if (state && code) {
        try {
            await connectorApi.complete(provider, String(state), String(code));
            if (startedOnPage) {
                await router.replace(pageOf(provider));
                return;
            }
            tell("Connectors.conn.return_ok", provider);
        } catch (e) {
            if (e.message) {
                said.value = null;
                notice.value = e.message;
            } else tell("Connectors.conn.return_error", provider);
        }
    } else if (result === "error") {
        const key = CONSENT_REFUSED.includes(String(reason)) ? "Connectors.conn.return_consent" : "Connectors.conn.return_error";
        tell(key, provider);
    }
    await clearReturn();
};

onMounted(async () => {
    if (!props.available || props.guest) return;
    // Coming back from a provider's sign-in the list is about to change, so only a plain visit starts from the last one.
    const last = route.query && route.query.connector ? null : seenOf("list", seenKey());
    if (last) {
        rows.value = connectorRows(last);
        loading.value = false;
    }
    await handleReturn();
    await load({ quiet: Boolean(last) });
});

// A sign-in window answers while this tab is already open, so its answer arrives as a change of address.
watch(() => route.query && route.query.connector, async (connector) => {
    if (!connector || !props.available || props.guest) return;
    await handleReturn();
    await load({ quiet: true });
});

// The tab is kept alive while another tab shows, so opening it again only refreshes the list behind what is shown.
let firstShown = true;
onActivated(() => {
    if (firstShown) {
        firstShown = false;
        return;
    }
    if (props.available && !props.guest) load({ quiet: true });
});
</script>

<style scoped>
.cx { display: flex; flex-direction: column; gap: 18px; min-width: 0; max-width: 1080px; }
.cx__head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px 16px; }
.cx__intro { display: flex; flex-direction: column; gap: 4px; min-width: 0; max-width: 680px; }
.cx__lead { margin: 0; font: var(--text-body); color: var(--ink-2); }
.cx__add { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
.cx__add-btn[aria-disabled="true"] { opacity: .55; cursor: not-allowed; }
.cx__notice { margin: 0; padding: 10px 14px; border-radius: var(--r-card); background: var(--surface); border: 1px solid var(--hairline); font: var(--text-body); color: var(--ink); }

.cx-section { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.cx-section__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.cx-section .ah-empty { margin: 0; }

.cx-yours__title { margin: 0; font: var(--text-h3); color: var(--ink); }
.cx-yours__all { display: inline-flex; align-items: center; gap: 6px; font: var(--text-body); color: var(--ink); text-decoration: none; border-radius: var(--r-input); }
.cx-yours__all:hover { color: var(--brand); }
.cx-yours__all:focus-visible { outline: none; box-shadow: var(--focus); }
.cx-yours__more { align-self: flex-start; padding: 2px 4px; margin-left: 50px; font: var(--text-body); color: var(--ink-2); text-decoration: none; border-radius: var(--r-input); }
.cx-yours__more:hover { color: var(--ink); text-decoration: underline; }
.cx-yours__more:focus-visible { outline: none; box-shadow: var(--focus); }

.cx-filters { display: flex; flex-wrap: wrap; gap: 8px; }
.cx-search { position: relative; display: flex; align-items: center; }
.cx-search__icon { position: absolute; left: 10px; color: var(--ink-2); pointer-events: none; }
.cx-search__input { width: 220px; padding-left: 30px; }
.cx-category .ah-input { width: auto; min-width: 160px; }

.cx-groups { display: flex; flex-direction: column; gap: 22px; }
.cx-group { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.cx-group__title { display: flex; align-items: center; gap: 8px; margin: 0; font: var(--text-h3); color: var(--ink); }
.cx-group__count { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 18px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); font: var(--text-small); color: var(--ink-2); }

.cx-grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(290px, 100%), 1fr)); gap: 10px; }
.cx-card {
    display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 6px 12px; min-width: 0; min-height: 64px;
    padding: 10px 12px; background: var(--surface); border: 1px solid var(--hairline); border-radius: var(--r-card);
    transition: border-color var(--motion-fast) var(--ease), background-color var(--motion-fast) var(--ease), box-shadow var(--motion-fast) var(--ease);
}
.cx-card:hover, .cx-card:focus-within { border-color: var(--brand-border); background: var(--surface-hover); box-shadow: var(--shadow-card); }
.cx-card__top { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 0; border: 0; background: transparent; text-align: left; cursor: pointer; border-radius: var(--r-input); color: var(--ink); }
.cx-card__top:focus-visible { outline: none; box-shadow: var(--focus); }
.cx-card__id { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cx-card__name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.cx-card__name { font: 600 13.5px/1.3 var(--font-ui); color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cx-card__tag { flex: none; color: var(--ink-2); }
.cx-card__line { font: var(--text-small); color: var(--ink-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.cx-card__action { display: flex; align-items: center; justify-content: flex-end; }
.cx-card__connect { display: inline-flex; align-items: center; gap: 4px; }
.cx-card__why { grid-column: 1 / -1; margin: 0; color: var(--ink-2); }
.cx-card--off .cx-card__top { opacity: .72; }

.cx-fade-enter-active, .cx-fade-leave-active { transition: opacity var(--motion-base) var(--ease-out); }
.cx-fade-enter-from, .cx-fade-leave-to { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
    .cx-card, .cx-fade-enter-active, .cx-fade-leave-active { transition: none; }
}

@media (max-width: 640px) {
    .cx__add { align-items: flex-start; }
    .cx-filters, .cx-search, .cx-category { width: 100%; }
    .cx-search__input, .cx-category .ah-input { width: 100%; }
    .cx-card__action .ah-btn { min-height: 40px; }
}
</style>
