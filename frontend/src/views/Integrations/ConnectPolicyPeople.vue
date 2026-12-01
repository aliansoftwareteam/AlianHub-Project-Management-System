<template>
    <div class="cpp" :data-test="`cpp-${provider}`">
        <div class="cpp__tools">
            <input v-model="query" type="search" class="ah-input cpp__search" :placeholder="$t('Connectors.policy.search_people')" :aria-label="$t('Connectors.policy.search_people')" data-test="cpp-search" />
            <select v-model="roleFilter" class="ah-input cpp__filter" :aria-label="$t('Connectors.policy.filter_role')" data-test="cpp-role-filter">
                <option value="all">{{ $t('Connectors.policy.all_roles') }}</option>
                <option v-for="role in ROLE_KEYS" :key="role" :value="String(role)">{{ roleName(role) }}</option>
            </select>
        </div>
        <p v-if="loadError" class="ah-field__error" role="alert">{{ loadError }}</p>
        <p v-else-if="loading" class="ah-small">{{ $t('Connectors.policy.loading') }}</p>
        <p v-else-if="!shown.length" class="ah-small" data-test="cpp-empty">{{ $t('Connectors.policy.no_people') }}</p>
        <ul v-else class="cpp__list" role="list">
            <li v-for="person in shown" :key="person.userId" class="cpp__row" :data-test="`cpp-person-${person.userId}`">
                <span class="cpp__who">
                    <span class="cpp__name">{{ nameOf(person) }}</span>
                    <span class="ah-small cpp__meta">
                        {{ roleName(person.roleType) }}
                        <span v-if="person.connected"> · {{ $t('Connectors.policy.connected') }}</span>
                        <span v-if="person.request === 'pending'" class="cpp__waiting" :data-test="`cpp-waiting-${person.userId}`"> · {{ $t('Connectors.policy.request_waiting') }}</span>
                    </span>
                </span>
                <span v-if="person.request === 'pending'" class="cpp__decide">
                    <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy === person.userId" :data-test="`cpp-approve-${person.userId}`" @click="decide(person, 'approve')">{{ $t('Connectors.policy.approve') }}</button>
                    <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :disabled="busy === person.userId" :data-test="`cpp-decline-${person.userId}`" @click="decide(person, 'decline')">{{ $t('Connectors.policy.decline') }}</button>
                </span>
                <span v-if="person.locked" class="ah-chip ah-chip--sm" :data-test="`cpp-locked-${person.userId}`">{{ $t('Connectors.policy.admin_always') }}</span>
                <select
                    v-else
                    class="ah-input cpp__select"
                    :value="person.own === null ? '' : person.own"
                    :disabled="busy === person.userId"
                    :aria-label="$t('Connectors.policy.person_label', { name: nameOf(person), app: name })"
                    :data-test="`cpp-setting-${person.userId}`"
                    @change="setPerson(person, $event.target.value)"
                >
                    <option value="">{{ $t('Connectors.policy.use_role', { setting: settingName(person.own === null ? person.applies : roleApplies(person)) }) }}</option>
                    <option v-for="setting in CONNECT_SETTINGS" :key="setting" :value="setting">{{ settingName(setting) }}</option>
                </select>
            </li>
        </ul>
        <p class="ah-small" role="status">{{ status }}</p>
        <p v-if="error" class="ah-field__error" role="alert">{{ error }}</p>
    </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useStore } from "vuex";
import { connectorApi } from "./connectorApi";
import { CONNECT_SETTINGS } from "./connectorCatalog";
import { ROLE_GUEST, ROLE_MEMBER, ROLE_OWNER, ROLE_ADMIN } from "@/utils/roles";

defineOptions({ name: "ConnectPolicyPeople" });

const props = defineProps({
    provider: { type: String, required: true },
    name: { type: String, required: true },
    roleSettings: { type: Object, default: () => ({}) },
    defaultSetting: { type: String, default: "allow" }
});
const emit = defineEmits(["changed"]);

const ROLE_KEYS = Object.freeze([ROLE_OWNER, ROLE_ADMIN, ROLE_MEMBER, ROLE_GUEST]);
const ROLE_WORD = Object.freeze({ [ROLE_OWNER]: "owner", [ROLE_ADMIN]: "admin", [ROLE_MEMBER]: "member", [ROLE_GUEST]: "guest" });

const { t } = useI18n();
const { getters } = useStore();
const people = ref([]);
const loading = ref(false);
const loadError = ref("");
const error = ref("");
const status = ref("");
const busy = ref("");
const query = ref("");
const roleFilter = ref("all");

const names = computed(() => Object.fromEntries((getters["users/users"] || []).map((user) => [String(user._id), user.Employee_Name])));
const nameOf = (person) => names.value[person.userId] || person.email || t("Connectors.conn.former_member");
const roleName = (role) => t(`Connectors.policy.role_${ROLE_WORD[role] || "member"}`);
const settingName = (setting) => t(`Connectors.policy.setting_${setting}`);
// What "Use role setting" would give this person now: their role's row, else the app's default.
const roleApplies = (person) => props.roleSettings[person.roleType] || props.defaultSetting;

const shown = computed(() => {
    const words = query.value.trim().toLowerCase();
    return people.value
        .filter((person) => roleFilter.value === "all" || String(person.roleType) === roleFilter.value)
        .filter((person) => !words || `${nameOf(person)} ${person.email}`.toLowerCase().includes(words))
        .sort((a, b) => Number(b.request === "pending") - Number(a.request === "pending") || nameOf(a).localeCompare(nameOf(b)));
});

const load = async () => {
    const asked = props.provider;
    people.value = [];
    loading.value = true;
    loadError.value = "";
    status.value = "";
    error.value = "";
    try {
        const out = await connectorApi.policyPeople(asked);
        if (asked === props.provider) people.value = out?.people || [];
    } catch (e) {
        if (asked === props.provider) loadError.value = e.message || t("Connectors.policy.load_failed");
    } finally {
        if (asked === props.provider) loading.value = false;
    }
};

const setPerson = async (person, value) => {
    busy.value = person.userId;
    error.value = "";
    status.value = "";
    try {
        const out = await connectorApi.setPersonPolicy(props.provider, person.userId, value || null);
        people.value = people.value.map((held) => (held.userId === person.userId ? { ...held, own: out.own, applies: out.applies, source: out.source } : held));
        status.value = t("Connectors.policy.saved_person", { name: nameOf(person) });
        emit("changed");
    } catch (e) {
        error.value = e.message || t("Connectors.policy.save_failed");
    } finally {
        busy.value = "";
    }
};

const decide = async (person, decision) => {
    busy.value = person.userId;
    error.value = "";
    try {
        await connectorApi.decideRequest(person.requestId, decision);
        people.value = people.value.map((held) => (held.userId === person.userId ? { ...held, request: decision === "approve" ? "approved" : "declined" } : held));
        status.value = t(decision === "approve" ? "Connectors.policy.approved" : "Connectors.policy.declined", { name: nameOf(person) });
        emit("changed");
    } catch (e) {
        error.value = e.message || t("Connectors.policy.save_failed");
    } finally {
        busy.value = "";
    }
};

watch(() => props.provider, load);
onMounted(load);
defineExpose({ load });
</script>

<style scoped>
.cpp { display: flex; flex-direction: column; gap: 8px; }
.cpp__tools { display: flex; flex-wrap: wrap; gap: 8px; }
.cpp__search { flex: 1 1 200px; min-width: 0; }
.cpp__filter, .cpp__select { width: auto; min-width: 0; }
.cpp__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.cpp__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 8px 0; border-top: 1px solid var(--hairline); }
.cpp__row:first-child { border-top: 0; }
.cpp__who { flex: 1 1 180px; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.cpp__name { font: var(--text-body); color: var(--ink); overflow-wrap: anywhere; }
.cpp__meta { color: var(--ink-2); }
.cpp__waiting { color: var(--warn-ink); }
.cpp__decide { display: flex; gap: 6px; }
</style>
