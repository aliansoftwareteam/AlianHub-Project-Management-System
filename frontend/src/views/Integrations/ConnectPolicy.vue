<template>
    <section v-if="shown" class="cpol" :data-test="provider ? `cpol-${provider}` : 'cpol'" :aria-labelledby="titleId">
        <div class="cpol__head">
            <h3 :id="titleId" class="ah-label">{{ $t('Connectors.policy.title') }}</h3>
            <div class="ah-tabs" role="tablist">
                <button type="button" class="ah-tab" :class="{ 'is-active': tab === 'role' }" role="tab" :aria-selected="tab === 'role'" data-test="cpol-tab-role" @click="tab = 'role'">{{ $t('Connectors.policy.by_role') }}</button>
                <button type="button" class="ah-tab" :class="{ 'is-active': tab === 'person' }" role="tab" :aria-selected="tab === 'person'" data-test="cpol-tab-person" @click="tab = 'person'">{{ $t('Connectors.policy.by_person') }}</button>
            </div>
        </div>
        <p class="ah-small cpol__lead">{{ $t('Connectors.policy.lead') }}</p>
        <p v-if="loadError" class="ah-field__error" role="alert">{{ loadError }}</p>
        <p v-else-if="loading" class="ah-small">{{ $t('Connectors.policy.loading') }}</p>

        <template v-else-if="tab === 'role'">
            <div class="cpol__scroll">
                <table class="cpol__table">
                    <thead>
                        <tr>
                            <th scope="col">{{ $t('Connectors.policy.app') }}</th>
                            <th v-for="role in ROLES" :key="role" scope="col">{{ roleName(role) }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="app in apps" :key="app.provider" :data-test="`cpol-app-${app.provider}`">
                            <th scope="row">
                                <span class="cpol__app">{{ appName(app) }}</span>
                                <span v-if="app.custom" class="ah-chip ah-chip--sm">{{ $t('Connectors.policy.custom') }}</span>
                            </th>
                            <td v-for="role in ROLES" :key="role">
                                <select
                                    class="ah-input cpol__select"
                                    :value="app.roles[role] || (app.addsApps ? app.default : '')"
                                    :disabled="busy === `${app.provider}:${role}`"
                                    :aria-label="$t('Connectors.policy.role_label', { role: roleName(role), app: appName(app) })"
                                    :data-test="`cpol-role-${app.provider}-${role}`"
                                    @change="setRole(app, role, $event.target.value)"
                                >
                                    <option v-if="!app.addsApps" value="">{{ $t('Connectors.policy.default', { setting: settingName(app.default) }) }}</option>
                                    <option v-for="setting in CONNECT_SETTINGS" :key="setting" :value="setting">{{ settingName(setting) }}</option>
                                </select>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p class="ah-small">{{ $t('Connectors.policy.admin_note') }}</p>
        </template>

        <template v-else>
            <label v-if="!provider && apps.length > 1" class="ah-field cpol__pick">
                <span class="ah-field__label">{{ $t('Connectors.policy.app') }}</span>
                <select v-model="picked" class="ah-input" data-test="cpol-pick-app">
                    <option v-for="app in apps" :key="app.provider" :value="app.provider">{{ appName(app) }}</option>
                </select>
            </label>
            <ConnectPolicyPeople
                v-if="pickedApp"
                :provider="pickedApp.provider"
                :name="appName(pickedApp)"
                :role-settings="pickedApp.roles"
                :default-setting="pickedApp.default"
            />
        </template>

        <p class="ah-small" role="status">{{ status }}</p>
        <p v-if="error" class="ah-field__error" role="alert">{{ error }}</p>
    </section>
</template>

<script setup>
import { computed, onMounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useStore } from "vuex";
import { connectorApi } from "./connectorApi";
import { CONNECT_SETTINGS } from "./connectorCatalog";
import ConnectPolicyPeople from "./ConnectPolicyPeople.vue";
import { ROLE_GUEST, ROLE_MEMBER, isOwnerOrAdmin } from "@/utils/roles";
import { connectorsOn } from "@/config/connectorsOn";

defineOptions({ name: "ConnectPolicy" });

/* Who may connect apps (task 116). Only an admin sees it; `provider` keeps it to one app, as on a custom app's row. */
/* `quiet` hides it when connectors are not on here, as in Security & Permissions. */
const props = defineProps({ provider: { type: String, default: "" }, quiet: { type: Boolean, default: false } });

const ROLES = Object.freeze([ROLE_MEMBER, ROLE_GUEST]);
const ROLE_WORD = Object.freeze({ [ROLE_MEMBER]: "member", [ROLE_GUEST]: "guest" });

const { t } = useI18n();
const { getters } = useStore();
const titleId = `cpol-${useId()}`;
const all = ref([]);
const loading = ref(false);
const loadError = ref("");
const error = ref("");
const status = ref("");
const busy = ref("");
const tab = ref("role");
const picked = ref("");
const unavailable = ref(false);

const isManager = computed(() => isOwnerOrAdmin(Number(getters["settings/companyUserDetail"]?.roleType)));
const apps = computed(() => {
    const list = props.provider ? all.value.filter((app) => app.provider === props.provider) : all.value;
    return [...list].sort((a, b) => Number(b.addsApps || false) - Number(a.addsApps || false) || Number(b.custom) - Number(a.custom) || String(a.name).localeCompare(String(b.name)));
});
const shown = computed(() => isManager.value && !unavailable.value && (loading.value || Boolean(loadError.value) || apps.value.length > 0));
const pickedApp = computed(() => apps.value.find((app) => app.provider === (props.provider || picked.value)) || apps.value[0] || null);
const roleName = (role) => t(`Connectors.policy.role_${ROLE_WORD[role]}`);
const settingName = (setting) => t(`Connectors.policy.setting_${setting}`);
const appName = (app) => (app.addsApps ? t("Connectors.policy.add_custom_apps") : app.name);

watch(tab, () => {
    status.value = "";
    error.value = "";
});

const load = async () => {
    if (!isManager.value) return;
    if (!(await connectorsOn())) {
        unavailable.value = true;
        return;
    }
    loading.value = true;
    loadError.value = "";
    try {
        all.value = (await connectorApi.policies())?.apps || [];
        if (!picked.value && apps.value[0]) picked.value = apps.value[0].provider;
    } catch (e) {
        if (props.quiet) unavailable.value = true;
        else loadError.value = e.message || t("Connectors.policy.load_failed");
    } finally {
        loading.value = false;
    }
};

const setRole = async (app, role, value) => {
    busy.value = `${app.provider}:${role}`;
    error.value = "";
    status.value = "";
    try {
        const out = await connectorApi.setRolePolicy(app.provider, role, value || null);
        all.value = all.value.map((held) => (held.provider === app.provider ? { ...held, roles: { ...held.roles, [role]: out.setting } } : held));
        status.value = t("Connectors.policy.saved_role", { role: roleName(role), app: appName(app) });
    } catch (e) {
        error.value = e.message || t("Connectors.policy.save_failed");
    } finally {
        busy.value = "";
    }
};

onMounted(load);
defineExpose({ load });
</script>

<style scoped>
.cpol { display: flex; flex-direction: column; gap: 8px; }
.cpol__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.cpol__lead { margin: 0; color: var(--ink-2); }
.cpol__scroll { overflow-x: auto; }
.cpol__table { width: 100%; border-collapse: collapse; }
.cpol__table th, .cpol__table td { padding: 6px 8px; border-top: 1px solid var(--hairline); text-align: left; font: var(--text-small); color: var(--ink); vertical-align: middle; }
.cpol__table thead th { border-top: 0; color: var(--ink-2); }
.cpol__app { margin-right: 6px; }
.cpol__select { width: auto; min-width: 0; }
.cpol__pick { max-width: 320px; }
</style>
