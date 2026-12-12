<template>
    <div class="ah-page ai-page yp" data-test="yc-page">
        <AiSidebar />
        <div class="ai-page__main">
            <div class="ah-toolbar">
                <router-link class="yp__back" :to="{ name: CUSTOMIZE_ROUTE, params: { cid: route.params.cid } }" data-test="yc-page-back">
                    <ShellIcon name="arrowLeft" :size="16" />{{ $t('Connectors.screen.connectors_title') }}
                </router-link>
            </div>

            <div class="yp__body ah-scroll">
                <h1 ref="heading" class="ah-h1 yp__title" tabindex="-1" data-test="yc-title">{{ $t('Connectors.screen.yours_title') }}</h1>

                <p v-if="notice" class="yp__notice" role="status" data-test="yc-notice">{{ notice }}</p>

                <div v-if="usable" class="yp__bar">
                    <label class="yp__search">
                        <span class="ah-sr-only">{{ $t('Connectors.screen.search_label') }}</span>
                        <ShellIcon name="search" :size="16" class="yp__search-icon" />
                        <input v-model="query" type="search" class="ah-input yp__search-input" :placeholder="$t('Connectors.yours.search_placeholder')" data-test="yc-search" />
                    </label>
                    <div class="yp__kinds" role="group" :aria-label="$t('Connectors.yours.kind_label')">
                        <button
                            v-for="value in KINDS"
                            :key="value"
                            type="button"
                            class="yp__kind"
                            :class="{ 'is-active': kind === value }"
                            :aria-pressed="kind === value ? 'true' : 'false'"
                            :data-test="`yc-kind-${value}`"
                            @click="kind = value"
                        >{{ $t(`Connectors.yours.kind_${value}`) }}</button>
                    </div>
                    <div class="yp__pop" @keydown.esc.stop="closePop('filter')" @focusout="onPopBlur">
                        <button
                            ref="filterButton"
                            type="button"
                            class="ah-btn ah-btn--secondary yp__icon-btn"
                            :class="{ 'is-on': addedByMe }"
                            :aria-expanded="openMenu === 'filter' ? 'true' : 'false'"
                            :aria-label="$t('Connectors.yours.filter')"
                            :title="$t('Connectors.yours.filter')"
                            data-test="yc-filter"
                            @click="toggle('filter')"
                        >
                            <ShellIcon name="filter" :size="16" />
                        </button>
                        <div v-if="openMenu === 'filter'" class="ah-card yp__menu">
                            <button
                                type="button"
                                class="yp__item"
                                :aria-pressed="addedByMe ? 'true' : 'false'"
                                data-test="yc-filter-mine"
                                @click="addedByMe = !addedByMe"
                            >
                                <span>{{ $t('Connectors.yours.added_by_me') }}</span>
                                <ShellIcon v-if="addedByMe" name="check" :size="14" />
                            </button>
                        </div>
                    </div>
                    <div class="yp__pop" @keydown.esc.stop="closePop('add')" @focusout="onPopBlur">
                        <button
                            ref="addButton"
                            type="button"
                            class="ah-btn ah-btn--primary yp__add"
                            :aria-expanded="openMenu === 'add' ? 'true' : 'false'"
                            data-test="yc-add"
                            @click="toggle('add')"
                        >
                            {{ $t('Connectors.page.add') }}<ShellIcon name="chevronDown" :size="14" />
                        </button>
                        <div v-if="openMenu === 'add'" class="ah-card yp__menu">
                            <button type="button" class="yp__item" data-test="yc-add-browse" @click="browse">{{ $t('Connectors.yours.browse') }}</button>
                            <button v-if="mayAdd" type="button" class="yp__item" data-test="yc-add-custom" @click="startAdd">{{ $t('Connectors.screen.add_custom') }}</button>
                        </div>
                    </div>
                </div>

                <p v-if="guest" class="ah-empty" data-test="yc-guest">{{ $t('Connectors.screen.guest') }}</p>
                <p v-else-if="off" class="ah-empty" data-test="yc-off">{{ $t('Connectors.conn.my_empty') }}</p>
                <p v-else-if="loading" class="ah-small" data-test="yc-loading">{{ $t('Connectors.screen.loading') }}</p>
                <p v-else-if="loadError" class="ah-field__error" role="alert" data-test="yc-load-error">{{ loadError }}</p>
                <p v-else-if="!items.length" class="ah-empty" data-test="yc-empty">{{ $t('Connectors.screen.yours_empty') }}</p>
                <p v-else-if="!shown.length" class="ah-empty" data-test="yc-none">{{ $t('Connectors.yours.no_match') }}</p>
                <template v-else>
                    <section v-for="section in sections" :key="section.key" class="yp__section" :data-test="`yc-section-${section.key}`">
                        <h2 class="yp__section-title">{{ $t(`Connectors.yours.section_${section.key}`) }}</h2>
                        <YourConnectorsList :items="section.items" @open="openDetail" @reconnect="openDetail" @changed="load({ quiet: true })" @notice="notice = $event" />
                    </section>
                </template>
            </div>
        </div>

        <AddCustomConnector v-if="adding" @close="adding = false" @added="onAdded" />
    </div>
</template>

<script setup>
import { computed, inject, nextTick, onMounted, ref, unref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { useStore } from "vuex";
import { ROLE_GUEST } from "@/utils/roles";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import AiSidebar from "@/views/Ai/AiSidebar.vue";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import { CONNECTOR_ROUTE, CUSTOMIZE_ROUTE } from "@/router/ai/customize";
import YourConnectorsList from "./YourConnectorsList.vue";
import AddCustomConnector from "./AddCustomConnector.vue";
import { connectorApi, keepSeen, readCatalogFlags, seenOf, seenWithin } from "./connectorApi";
import { connectorRows } from "./connectorCatalog";
import { providerLabel } from "./connectorLabels";
import { filterYours, KIND, yourItems } from "./yourConnectors";

defineOptions({ name: "YourConnectorsPage" });

const KINDS = Object.freeze([KIND.ALL, KIND.BUILTIN, KIND.CUSTOM]);
const FRESH_MS = 60 * 1000;

const { t, te } = useI18n();
const route = useRoute();
const router = useRouter();
const { getters } = useStore();
const guest = computed(() => Number(getters["settings/companyUserDetail"]?.roleType) === ROLE_GUEST);
const off = ref(false);
const usable = computed(() => !guest.value && !off.value);
const notice = ref("");
const heading = ref(null);
const filterButton = ref(null);
const addButton = ref(null);

const loading = ref(true);
const loadError = ref("");
const items = ref([]);
const mayAdd = ref(false);
const adding = ref(false);
const query = ref("");
const kind = ref(KIND.ALL);
const addedByMe = ref(false);
const openMenu = ref("");

const shown = computed(() => filterYours(items.value, { query: query.value, kind: kind.value, addedByMe: addedByMe.value }));
const sections = computed(() => [
    { key: "attention", items: shown.value.filter((item) => item.attention) },
    { key: "active", items: shown.value.filter((item) => !item.attention) }
].filter((section) => section.items.length));

const toggle = (name) => { openMenu.value = openMenu.value === name ? "" : name; };
const closePop = (name) => {
    openMenu.value = "";
    (name === "filter" ? filterButton : addButton).value?.focus();
};
const onPopBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) openMenu.value = "";
};

// A member who may not add apps gets no custom list (404 on an install without it), which leaves the built-in ones.
const readServers = async () => {
    try {
        const res = await apiRequest("get", `${env.CONNECTORS}/servers`);
        return res?.data?.status ? res.data.data : { servers: [], mayAdd: false };
    } catch (e) {
        return { servers: [], mayAdd: false };
    }
};

const userId = inject("$userId", "");
const seenKey = () => `${route.params.cid}:${unref(userId)}`;

const show = (list, custom) => {
    mayAdd.value = custom.mayAdd === true;
    items.value = yourItems({ mine: connectorRows(list).mine, servers: custom.servers || [], nameOf: (provider) => providerLabel(t, te, provider) });
};

/* The Connectors tab keeps what it last read, so a visit shows that at once and reads the fresh list behind it. */
const load = async ({ quiet = false } = {}) => {
    if (!quiet) loading.value = true;
    loadError.value = "";
    try {
        const [list, custom] = await Promise.all([connectorApi.list(), readServers()]);
        keepSeen("list", seenKey(), list);
        keepSeen("servers", seenKey(), custom);
        show(list, custom);
    } catch (e) {
        if (!quiet || !items.value.length) loadError.value = e.message || t("Connectors.conn.load_failed");
    } finally {
        loading.value = false;
    }
};

const loadFirst = () => {
    const list = seenOf("list", seenKey());
    if (!list) return load();
    const custom = seenOf("servers", seenKey());
    show(list, custom || { servers: [], mayAdd: false });
    loading.value = false;
    // Opened from Show all, the tab read both lists a moment ago, so they are not asked for again.
    if (custom && seenWithin("list", seenKey(), FRESH_MS) && seenWithin("servers", seenKey(), FRESH_MS)) return undefined;
    return load({ quiet: true });
};

const openDetail = (item) => router.push({ name: CONNECTOR_ROUTE, params: { cid: route.params.cid, provider: item.provider } });
const browse = () => router.push({ name: CUSTOMIZE_ROUTE, params: { cid: route.params.cid } });
const startAdd = () => {
    openMenu.value = "";
    adding.value = true;
};
const onAdded = () => {
    adding.value = false;
    load({ quiet: true });
};

/* The Connectors tab read the install's flags a moment ago; opened directly, the page reads them itself. */
const registryOn = async () => {
    const last = seenOf("catalog", seenKey());
    if (last) return last.registry === true;
    try {
        return (await readCatalogFlags(seenKey())).registry === true;
    } catch (e) {
        return false;
    }
};

onMounted(async () => {
    nextTick(() => heading.value?.focus());
    if (guest.value) {
        loading.value = false;
        return;
    }
    if (!(await registryOn())) {
        off.value = true;
        loading.value = false;
        return;
    }
    await loadFirst();
});
</script>

<style>
@import "../Ai/style.css";
</style>

<style scoped>
.yp__back { display: inline-flex; align-items: center; gap: 8px; font: var(--text-body); color: var(--ink-2); text-decoration: none; border-radius: var(--r-input); }
.yp__back:hover { color: var(--ink); }
.yp__back:focus-visible { outline: none; box-shadow: var(--focus); }
.yp__body { flex: 1; min-height: 0; overflow: auto; padding: 20px 24px 32px; display: flex; flex-direction: column; gap: 18px; box-sizing: border-box; }
.yp__body > * { width: 100%; max-width: 1080px; }
.yp__title { margin: 0; }
.yp__title:focus { outline: none; }
.yp__notice { margin: 0; padding: 10px 14px; border-radius: var(--r-card); background: var(--surface); border: 1px solid var(--hairline); font: var(--text-body); color: var(--ink); }
.yp__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.yp__search { position: relative; flex: 1 1 260px; display: flex; align-items: center; min-width: 0; }
.yp__search-icon { position: absolute; left: 12px; color: var(--ink-2); pointer-events: none; }
.yp__search-input { width: 100%; padding-left: 36px; }
.yp__kinds { display: inline-flex; gap: 2px; padding: 3px; border-radius: var(--r-input); background: var(--surface-2); border: 1px solid var(--hairline); }
.yp__kind { padding: 5px 12px; border: 1px solid transparent; border-radius: var(--r-input); background: transparent; font: var(--text-body); color: var(--ink-2); cursor: pointer; }
.yp__kind:hover { color: var(--ink); }
.yp__kind.is-active { background: var(--surface); border-color: var(--hairline); color: var(--ink); }
.yp__kind:focus-visible { outline: none; box-shadow: var(--focus); }
.yp__pop { position: relative; }
.yp__icon-btn { min-width: 36px; justify-content: center; }
.yp__icon-btn.is-on { border-color: var(--brand); color: var(--brand); }
.yp__add { display: inline-flex; align-items: center; gap: 6px; }
.yp__menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 20; display: flex; flex-direction: column; min-width: 200px; padding: 6px; }
.yp__item { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 10px; border: 0; background: transparent; text-align: left; font: var(--text-body); color: var(--ink); cursor: pointer; border-radius: var(--r-input); white-space: nowrap; }
.yp__item:hover { background: var(--surface-hover); }
.yp__item:focus-visible { outline: none; box-shadow: var(--focus); }
.yp__section { display: flex; flex-direction: column; gap: 6px; }
.yp__section-title { margin: 0; font: var(--text-h3); color: var(--ink); }
@media (max-width: 640px) {
    .yp__body { padding: 12px 16px 24px; }
    .yp__kinds { order: 3; }
}
</style>
