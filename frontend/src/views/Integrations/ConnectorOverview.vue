<template>
    <div class="co">
        <div class="co__main">
            <p class="co__about">{{ about }}</p>

            <h2 class="ah-h3">{{ $t('Connectors.screen.connectors_title') }}</h2>
            <section class="ah-card co__card" data-test="cx-page-connection">
                <header class="co__card-head">
                    <ConnectorTile :provider="detail.provider" :name="name" />
                    <span class="co__card-name">{{ name }}</span>
                    <span class="co__status" data-test="cx-page-status">
                        <span class="ah-dot" :class="detail.connection.connected ? statusDot({ connection: detail.connection }) : 'co__dot--off'" aria-hidden="true"></span>
                        <span>{{ statusText }}</span>
                    </span>
                </header>

                <p v-if="attention" class="co__alert" role="alert">{{ detail.connection.status === 'reauth_required' ? $t('Connectors.conn.reauth_note') : $t('Connectors.conn.broken_note') }}</p>

                <dl class="co__facts">
                    <div v-if="detail.source.url" class="co__fact">
                        <dt>{{ $t('Connectors.page.connector_url') }}</dt>
                        <dd class="co__url">
                            <span class="ah-mono" data-test="cx-page-address">{{ detail.source.url }}</span>
                            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="copied ? $t('Connectors.conn.copied') : $t('Connectors.conn.copy')" data-test="cx-page-copy" @click="copy">
                                <ShellIcon :name="copied ? 'check' : 'copy'" :size="14" />
                            </button>
                        </dd>
                    </div>

                    <div v-for="group in toolGroups" :key="group.id" class="co__fact" :data-test="`cx-overview-${group.id}`">
                        <dt>{{ $t(`Connectors.detail.group_${group.id}`) }}</dt>
                        <dd>{{ group.names }}</dd>
                    </div>
                    <div v-if="!toolGroups.length" class="co__fact">
                        <dt>{{ $t('Connectors.detail.tools_title') }}</dt>
                        <dd data-test="cx-overview-no-tools">{{ noTools }}</dd>
                    </div>
                    <div v-if="hidesTools" class="co__fact">
                        <dt></dt>
                        <dd>
                            <button type="button" class="co__link" :aria-expanded="allTools ? 'true' : 'false'" data-test="cx-overview-show-all" @click="allTools = !allTools">
                                {{ allTools ? $t('Connectors.page.show_less') : $t('Connectors.page.show_all', { n: toolCount }) }}
                            </button>
                        </dd>
                    </div>

                    <template v-if="detail.connection.connected">
                        <div v-if="detail.connection.account && detail.connection.account.label" class="co__fact">
                            <dt>{{ $t('Connectors.conn.account') }}</dt>
                            <dd data-test="cx-page-account">{{ detail.connection.account.label }}</dd>
                        </div>
                        <div class="co__fact">
                            <dt>{{ $t('Connectors.detail.signed_in_with') }}</dt>
                            <dd>{{ detail.connection.signIn === 'personal_token' ? $t('Connectors.detail.sign_in_token') : $t('Connectors.detail.sign_in_oauth') }}</dd>
                        </div>
                        <div v-if="detail.connection.connectedAt" class="co__fact">
                            <dt>{{ $t('Connectors.conn.col_connected') }}</dt>
                            <dd>{{ formatDate(detail.connection.connectedAt) }}</dd>
                        </div>
                        <div class="co__fact">
                            <dt>{{ $t('Connectors.conn.col_used') }}</dt>
                            <dd>{{ detail.connection.lastUsedAt ? formatDate(detail.connection.lastUsedAt) : $t('Connectors.conn.never_used') }}</dd>
                        </div>
                    </template>
                </dl>

                <slot name="products" />
            </section>
        </div>

        <aside class="co__side" data-test="cx-page-side">
            <dl class="co__info">
                <div>
                    <dt>{{ $t('Connectors.page.source') }}</dt>
                    <dd data-test="cx-page-source">{{ sourceName }}</dd>
                </div>
                <div v-if="sendsTo.length">
                    <dt>{{ $t('Connectors.page.safety') }}</dt>
                    <dd>{{ $t('Connectors.page.sends_to') }}</dd>
                    <dd v-for="host in sendsTo" :key="host" class="ah-mono" data-test="cx-page-host">{{ host }}</dd>
                </div>
                <div v-if="detail.signIn.length">
                    <dt>{{ $t('Connectors.page.authorization') }}</dt>
                    <dd>{{ $t('Connectors.page.sign_in_required') }}</dd>
                    <dd v-for="way in detail.signIn" :key="way" class="ah-small">{{ way === 'token' ? $t('Connectors.detail.sign_in_token') : $t('Connectors.detail.sign_in_oauth') }}</dd>
                </div>
                <div v-if="!detail.custom">
                    <dt>{{ $t('Connectors.screen.category_label') }}</dt>
                    <dd><span class="ah-chip">{{ $t(`Connectors.catalog.category_${categoryOf(detail.provider)}`) }}</span></dd>
                </div>
                <div>
                    <dt>{{ $t('Connectors.page.your_role') }}</dt>
                    <dd data-test="cx-page-role">{{ $t(`Connectors.policy.setting_${detail.allowed.setting}`) }}</dd>
                </div>
            </dl>
        </aside>
    </div>
</template>

<script setup>
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import ConnectorTile from "./ConnectorTile.vue";
import { formatDate, statusLabel } from "./connectorLabels";
import { categoryOf, groupTools, needsAttention, statusDot } from "./connectorCatalog";

defineOptions({ name: "ConnectorOverview" });

const props = defineProps({
    detail: { type: Object, required: true },
    name: { type: String, required: true },
    about: { type: String, required: true },
    sourceName: { type: String, required: true },
    state: { type: Object, required: true }
});

const SHOWN_PER_GROUP = 6;

const { t, te } = useI18n();
const allTools = ref(false);
const copied = ref(false);

const attention = computed(() => needsAttention({ connection: props.detail.connection.connected ? props.detail.connection : null }));
const statusText = computed(() => {
    if (!props.detail.connection.connected) return t("Connectors.page.not_connected");
    return attention.value ? statusLabel(t, te, props.detail.connection.status) : t("Connectors.conn.status_connected");
});

const grouped = computed(() => {
    const groups = groupTools(props.state.tools);
    return ["read", "write"].map((id) => ({ id, tools: groups[id] })).filter((group) => group.tools.length);
});
const toolCount = computed(() => grouped.value.reduce((sum, group) => sum + group.tools.length, 0));
const hidesTools = computed(() => grouped.value.some((group) => group.tools.length > SHOWN_PER_GROUP));
const toolGroups = computed(() => grouped.value.map((group) => {
    const shown = allTools.value ? group.tools : group.tools.slice(0, SHOWN_PER_GROUP);
    return { id: group.id, names: `${shown.map(props.state.toolName).join(", ")}${shown.length < group.tools.length ? ", …" : ""}` };
}));
const noTools = computed(() => {
    if (props.state.loading) return t("Connectors.detail.tools_loading");
    if (!props.state.live && props.detail.toolsFrom === "connection") return t("Connectors.detail.list_not_connected", { provider: props.name });
    return t("Connectors.detail.tools_none");
});

const hostOf = (url) => {
    try {
        return new URL(url).host;
    } catch (e) {
        return "";
    }
};
const sendsTo = computed(() => {
    if (props.detail.source.hosts.length) return props.detail.source.hosts;
    const host = hostOf(props.detail.source.url);
    return host ? [host] : [];
});

const copy = async () => {
    try {
        await navigator.clipboard.writeText(props.detail.source.url);
        copied.value = true;
    } catch (e) {
        copied.value = false;
    }
};
</script>

<style scoped>
.co { display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 32px; }
.co__main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.co__about { margin: 0 0 8px; font: var(--text-body); line-height: 1.6; color: var(--ink); }
.co__card { display: flex; flex-direction: column; gap: 14px; padding: 16px; min-width: 0; }
.co__card-head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.co__card-name { flex: 1; min-width: 0; font: 600 13.5px/1.3 var(--font-ui); color: var(--ink); overflow-wrap: anywhere; }
.co__status { display: inline-flex; align-items: center; gap: 6px; font: var(--text-small); color: var(--ink-2); }
.co__dot--off { background: var(--ink-3); }
.co__alert { margin: 0; padding: 8px 12px; border-radius: var(--r-card); background: var(--warn-bg); color: var(--warn-ink); font: var(--text-small); }
.co__facts { margin: 0; display: grid; gap: 12px; }
.co__fact { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 12px; align-items: baseline; }
.co__fact dt, .co__info dt { font: var(--text-small); color: var(--ink-2); }
.co__fact dd, .co__info dd { margin: 0; font: var(--text-body); color: var(--ink); overflow-wrap: anywhere; }
.co__url { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.co__link { padding: 0; border: 0; background: transparent; font: var(--text-small); color: var(--ink); text-decoration: underline; cursor: pointer; border-radius: var(--r-input); }
.co__link:focus-visible { outline: none; box-shadow: var(--focus); }
.co__side { min-width: 0; }
.co__info { margin: 0; display: flex; flex-direction: column; gap: 20px; }
.co__info > div { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
@media (max-width: 860px) {
    .co { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 480px) {
    .co__fact { grid-template-columns: 1fr; gap: 2px; }
}
</style>
