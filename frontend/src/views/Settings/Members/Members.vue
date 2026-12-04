<template>
    <div class="mbv">
        <template v-if="canSeeMembers">
            <Teleport v-if="toolbarReady" to="#top_section">
                <span class="ah-mono mbv__seats">{{ $t('Members.seats', { count: activeCount, plan: seatLabel }) }}</span>
                <button v-if="canInvite" type="button" class="ah-btn ah-btn--primary ah-btn--sm" @click="inviteOpen = !inviteOpen">
                    <ShellIcon name="plus" :size="14" /> {{ $t('Members.invite') }}
                </button>
            </Teleport>

            <AdminOnlyNote v-if="!canInvite" what="invite" class="mbv__admin-only" />

            <div v-if="mailFailed" class="mbv__notice" role="alert" data-test="invite-mail-failed">
                <ShellIcon name="alert" :size="15" />
                <span class="mbv__notice-text">{{ $t('Members.invite_mail_failed') }}</span>
                <button v-if="mailFailed.link" type="button" class="ah-btn ah-btn--secondary ah-btn--sm" @click="copyLink(mailFailed.link)">
                    <ShellIcon name="link" :size="14" /> {{ $t('Members.copy_link') }}
                </button>
                <button type="button" class="mbv__notice-x" :aria-label="$t('Members.dismiss_notice')" @click="mailFailed = null">×</button>
            </div>

            <section v-if="canInvite && inviteOpen" class="mbv__invite">
                <div class="mbv__invite-row">
                    <div class="mbv__chips" :class="{ 'is-error': errors.email }" @click="focusEmail">
                        <span v-for="mail in emails" :key="mail" class="ah-chip">
                            {{ mail }}
                            <button type="button" class="mbv__chip-x" :aria-label="$t('Members.remove')" @click.stop="removeEmail(mail)">×</button>
                        </span>
                        <input
                            ref="emailInput"
                            v-model.trim="emailDraft"
                            class="mbv__chip-input"
                            type="email"
                            :placeholder="emails.length ? '' : $t('Members.invite_emails_ph')"
                            @keydown="onEmailKey"
                            :aria-label="$t('Members.invite_emails')"
                            @blur="commitEmail()"
                            @input="errors.email = ''"
                        />
                    </div>
                    <select v-model="role" class="ah-input mbv__select" :class="{ 'ah-input--error': errors.role }" :aria-label="$t('Members.invite_role')" @change="onRolePicked">
                        <option :value="null" disabled>{{ $t('Members.invite_role') }}</option>
                        <option v-for="r in inviteRoles" :key="r.key" :value="r.key">{{ r.name }}</option>
                    </select>
                    <select v-if="designationList.length" v-model="designation" class="ah-input mbv__select" :aria-label="$t('Members.invite_designation')">
                        <option :value="null">{{ $t('Members.invite_designation_optional') }}</option>
                        <option v-for="d in designationList" :key="d.key" :value="d.key">{{ d.name }}</option>
                    </select>
                    <button type="button" class="ah-btn ah-btn--primary" :disabled="!canSend" @click="sendInvites()">
                        {{ sending ? $t('Members.invite_sending') : $t('Members.invite_send') }}
                    </button>
                </div>

                <div v-if="errors.email" class="ah-field__error">{{ errors.email }}</div>
                <div v-else-if="errors.role" class="ah-field__error">{{ errors.role }}</div>

                <div class="mbv__meaning">
                    <p v-if="roleMeaning"><strong>{{ roleName(role) }}:</strong> {{ roleMeaning }}</p>
                    <p v-if="lastInviteLink">
                        {{ $t('Members.invite_or_link') }}
                        <button type="button" class="mbv__link" @click="copyLink(lastInviteLink)">{{ shortLink(lastInviteLink) }}</button>
                    </p>
                    <p v-else class="mbv__muted">{{ $t('Members.no_link_yet') }}</p>
                </div>
            </section>

            <div class="mbv__bar">
                <div class="ah-tabs">
                    <button type="button" class="ah-tab" :class="{ 'is-active': tab === 0 }" @click="tab = 0">
                        {{ $t('Members.tab_all') }}<span class="ah-mono mbv__tab-n">{{ activeList.length }}</span>
                    </button>
                    <button type="button" class="ah-tab" :class="{ 'is-active': tab === 1 }" @click="tab = 1">
                        {{ $t('Members.tab_removed') }}<span class="ah-mono mbv__tab-n">{{ removedList.length }}</span>
                    </button>
                </div>
                <div class="mbv__search">
                    <ShellIcon name="search" :size="15" />
                    <input v-model.trim="search" class="mbv__search-input" type="search" :placeholder="$t('Members.search_ph')" />
                </div>
            </div>

            <section class="ah-card mbv__table">
                <div class="mbv__row mbv__row--head" :style="gridStyle">
                    <span class="ah-label">{{ $t('Members.col_person') }}</span>
                    <span class="ah-label">{{ $t('Members.col_role') }}</span>
                    <span v-if="ssoOn" class="ah-label">{{ $t('Members.col_signin') }}</span>
                    <span class="ah-label">{{ $t('Members.col_last_active') }}</span>
                    <span></span>
                </div>

                <template v-for="item in visibleList" :key="item.requestId || item._id">
                <div class="mbv__row" :class="{ 'is-pending': item.status !== 2 }" :style="gridStyle">
                    <div class="mbv__person">
                        <span v-if="item.Employee_profileImageURL || item.status === 2" class="ah-avatar">
                            <AvatarImage :src="item.Employee_profileImageURL" :alt="item.Employee_Name">{{ initial(item) }}</AvatarImage>
                        </span>
                        <span v-else class="mbv__avatar-pending" aria-hidden="true"></span>
                        <div class="mbv__person-text">
                            <div class="mbv__name">{{ item.Employee_Name || item.userEmail }}</div>
                            <div v-if="item.status === 2" class="mbv__mail">{{ item.userEmail }}</div>
                            <div v-else class="mbv__mail">
                                {{ $t('Members.invited_on', { date: invitedOn(item) }) }} ·
                                <button type="button" class="mbv__link" @click="resend(item)">{{ $t('Members.resend') }}</button>
                            </div>
                        </div>
                    </div>

                    <div class="mbv__role">
                        <select
                            v-if="canChangeRole(item)"
                            class="mbv__role-select"
                            :value="item.roleType"
                            :aria-label="$t('Members.role_of', { name: item.Employee_Name || item.userEmail })"
                            @change="changeRole(item, Number($event.target.value), $event.target)"
                        >
                            <option v-for="r in inviteRoles" :key="r.key" :value="r.key">{{ r.name }}</option>
                        </select>
                        <span v-else>{{ roleName(item.roleType) }}</span>
                    </div>

                    <div v-if="ssoOn" class="mbv__signin">
                        <template v-if="item.status === 2">
                            <span class="ah-dot" :class="usesSso(item) ? 'ah-dot--ok' : 'ah-dot--warn'"></span>
                            <span>{{ usesSso(item) ? $t('Members.signin_sso', { name: ssoName }) : $t('Members.signin_password') }}</span>
                        </template>
                        <span v-else class="mbv__muted">—</span>
                    </div>

                    <div class="mbv__seen ah-mono">{{ lastActive(item) }}</div>

                    <div class="mbv__actions">
                        <button
                            v-if="canRemove(item)"
                            type="button"
                            class="ah-btn ah-btn--ghost ah-btn--sm mbv__dots"
                            :aria-label="$t('Members.remove')"
                            @click.stop="menuFor = menuFor === item.requestId ? '' : item.requestId"
                        >
                            <ShellIcon name="dots" :size="16" />
                        </button>
                        <div v-if="menuFor === item.requestId" class="ah-pop mbv__pop" @click.stop>
                            <button v-if="item.status !== 2 && inviteLink(item)" type="button" class="ah-pop__item" @click="copyLink(inviteLink(item)), menuFor = ''">
                                <ShellIcon name="link" :size="15" /> {{ $t('Members.copy_link') }}
                            </button>
                            <button v-if="tab === 1" type="button" class="ah-pop__item" @click="resend(item), menuFor = ''">
                                <ShellIcon name="mail" :size="15" /> {{ $t('Members.resend') }}
                            </button>
                            <button v-else type="button" class="ah-pop__item mbv__danger" @click="removeMember(item)">
                                <ShellIcon name="trash" :size="15" /> {{ $t('Members.remove') }}
                            </button>
                        </div>
                    </div>
                </div>
                <div v-if="agentUnder(item)" class="mbv__agent" data-test="member-agent">
                    <span class="ah-avatar ah-avatar--agent ah-avatar--sm" aria-hidden="true"><ShellIcon name="agent" :size="11" /></span>
                    <span class="mbv__agent-name">{{ agentUnder(item).mine ? $t('TaskPanel.my_ai', { name: agentUnder(item).name }) : agentUnder(item).name }}</span>
                    <span class="ah-chip ah-chip--agent">{{ $t('Members.agent_tag') }}</span>
                    <span class="mbv__agent-note">{{ $t('Members.agent_connected_by', { name: agentUnder(item).ownerName || item.Employee_Name }) }} · {{ lastWorked(agentUnder(item)) }} · {{ $t('Members.agent_no_seat') }}</span>
                    <span v-if="agentUnder(item).mine" class="mbv__agent-note mbv__agent-where" data-test="member-agent-where">{{ $t('Members.agent_hand_where') }}</span>
                </div>
                </template>

                <EmptyState
                    v-if="!visibleList.length && search"
                    compact
                    class="ah-empty mbv__empty"
                    illustration="search"
                    data-test="members-no-match"
                    :title="$t('Members.empty_search')"
                    :action-label="$t('Members.clear_search')"
                    @action="search = ''"
                />
                <EmptyState
                    v-else-if="!visibleList.length"
                    compact
                    class="ah-empty mbv__empty"
                    illustration="people"
                    data-test="members-empty"
                    :title="$t('Members.empty_all')"
                    :action-label="$t('Members.invite')"
                    :action-allowed="canInvite && !inviteOpen"
                    @action="inviteOpen = true"
                />
            </section>
        </template>
        <AppState v-else kind="denied" />
    </div>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import AvatarImage from "@/components/atom/AvatarImage/AvatarImage.vue";
import { useStore } from "vuex";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import Swal from '@/utils/lazySwal';
import AppState from "@/components/molecules/AppState/AppState.vue";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import AdminOnlyNote from "@/components/molecules/AdminOnlyNote/AdminOnlyNote.vue";
import EmptyState from "@/components/atom/EmptyState/EmptyState.vue";
import { useCustomComposable } from "@/composable";
import { apiRequest, apiRequestWithoutCompnay } from "@/services";
import * as env from "@/config/env";
import { memberData } from "./helperMember.js";
import { fetchConnectedAgents } from "@/views/Ai/useRunnableAgents";
import { ROLE_GUEST, ROLE_OWNER, ROLE_ADMIN, ROLE_MEMBER } from "@/utils/roles";

defineOptions({ name: "MembersSettings" });

const { t } = useI18n();
const $toast = useToast();
const { getters, commit } = useStore();
const { checkPermission } = useCustomComposable();
const { getCompanyUsers } = memberData();

const companyId = inject("$companyId");
const userId = inject("$userId");

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const listing = ref([]);
const connectedAgents = ref([]);
const tab = ref(0);
const search = ref("");
// ⌘K opens a person here with ?q=…; watched, not read once, because Members may already be open.
const route = useRoute();
watch(() => (typeof route?.query?.q === "string" ? route.query.q : ""), (term) => { search.value = term; }, { immediate: true });
const inviteOpen = ref(false);
const emails = ref([]);
const emailDraft = ref("");
const emailInput = ref(null);
const role = ref(null);
const designation = ref(null);
const sending = ref(false);
const menuFor = ref("");
const lastInviteLink = ref("");
const mailFailed = ref(null);
const ssoConfig = ref(null);
const toolbarReady = ref(false);
const errors = reactive({ email: "", role: "" });

const canSeeMembers = computed(() => checkPermission("settings.settings_role_management") !== null
    && checkPermission("settings.settings_designation") !== null
    && checkPermission("settings.settings_member_list") === true);
const canInvite = computed(() => checkPermission("settings.settings_invite_member") === true);
const canEditRoles = computed(() => checkPermission("settings.settings_role_management") === true);

const companies = computed(() => getters["settings/companies"] || []);
const currentCompany = computed(() => getters["settings/selectedCompany"] || {});
const company = computed(() => companies.value.find((c) => c._id === companyId.value) || {});
const rolesGetter = computed(() => getters["settings/roles"] || []);
const inviteRoles = computed(() => (getters["settings/withoutOwnerRoles"] || []).filter((r) => !r.isDelete));
const designationList = computed(() => (getters["settings/designations"] || []).filter((d) => !d.isDelete && d.key !== 0));
const hasValidEmail = computed(() => emails.value.length > 0 || EMAIL_RE.test(String(emailDraft.value || "").toLowerCase()));
const canSend = computed(() => !sending.value && role.value !== null && role.value !== "" && hasValidEmail.value);

const activeList = computed(() => listing.value.filter((u) => !u.isDelete));
const removedList = computed(() => listing.value.filter((u) => u.isDelete));
const activeCount = computed(() => activeList.value.length);
const seatLabel = computed(() => {
    const seats = currentCompany.value?.planFeature?.users;
    return typeof seats === "number" && seats > 0 ? String(seats) : t("Members.unlimited");
});

const visibleList = computed(() => {
    const term = search.value.toLowerCase();
    const source = tab.value === 0 ? activeList.value : removedList.value;
    if (!term) return source;
    return source.filter((u) => `${u.Employee_Name || ""} ${u.userEmail || ""}`.toLowerCase().includes(term));
});

const ssoOn = computed(() => !!(ssoConfig.value && ssoConfig.value.isEnabled && (ssoConfig.value.domains || []).length));
const ssoName = computed(() => ssoConfig.value?.displayName || String(ssoConfig.value?.provider || "").toUpperCase());
const gridStyle = computed(() => ({ gridTemplateColumns: ssoOn.value ? "1fr 132px 132px 92px 34px" : "1fr 132px 92px 34px" }));

const roleMeaning = computed(() => ([ROLE_GUEST, ROLE_OWNER, ROLE_ADMIN, ROLE_MEMBER].includes(role.value) ? t(`Members.role_desc.${role.value}`) : ""));

function roleName(key) {
    const hit = rolesGetter.value.find((r) => r.key === key);
    return hit ? hit.name : "—";
}

function initial(item) {
    return (item.Employee_Name || item.userEmail || "?").trim().charAt(0).toUpperCase();
}

function invitedOn(item) {
    const raw = item.createdAt || item.updatedAt;
    if (!raw) return "—";
    return new Date(raw).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const shortSpan = (minutes) => {
    if (minutes < 60) return `${minutes}m`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
    return `${Math.floor(minutes / 1440)}d`;
};

function lastActive(item) {
    if (item.status !== 2 || item.lastActive === null || item.lastActive === undefined) return "—";
    const minutes = Math.floor((Date.now() - Number(item.lastActive) * 1000) / 60000);
    if (!Number.isFinite(minutes) || minutes < 0) return "—";
    if (minutes < 1) return t("Members.last_active_now");
    return shortSpan(minutes);
}

/* A connected AI is drawn under its person and kept out of `listing`, so no seat count and no tab count ever includes it. */
const agentsByOwner = computed(() => new Map(connectedAgents.value.map((agent) => [String(agent.ownerId), agent])));

function agentUnder(item) {
    if (tab.value !== 0 || item.status !== 2 || item.isDelete || !item.userId) return null;
    return agentsByOwner.value.get(String(item.userId)) || null;
}

function lastWorked(agent) {
    const minutes = Math.floor((Date.now() - new Date(agent.lastWorkedAt).getTime()) / 60000);
    if (!Number.isFinite(minutes) || minutes < 1) return t("Members.agent_last_worked_now");
    return t("Members.agent_last_worked", { when: shortSpan(minutes) });
}

function usesSso(item) {
    const domain = String(item.userEmail || "").split("@")[1];
    return !!domain && (ssoConfig.value?.domains || []).includes(domain.toLowerCase());
}

function inviteLink(item) {
    const rowId = item.requestId || item._id;
    if (!rowId || !item.linkId) return "";
    return `${window.location.origin}/#/invitation?companyId=${companyId.value}-${rowId}&token=${encodeURIComponent(item.linkId)}`;
}

function shortLink(link) {
    return link.replace(/^https?:\/\//, "");
}

function onEmailKey(event) {
    if (["Enter", ",", " "].includes(event.key)) {
        event.preventDefault();
        commitEmail();
    }
}

function focusEmail() {
    if (emailInput.value) emailInput.value.focus();
}

function commitEmail() {
    const value = emailDraft.value.replace(/,$/, "").trim().toLowerCase();
    if (!value) return;
    if (!EMAIL_RE.test(value)) {
        errors.email = t("Members.err_email");
        return;
    }
    if (emails.value.includes(value)) {
        errors.email = t("Members.err_duplicate");
        return;
    }
    emails.value.push(value);
    emailDraft.value = "";
    errors.email = "";
}

function removeEmail(mail) {
    emails.value = emails.value.filter((m) => m !== mail);
}

async function onRolePicked() {
    errors.role = "";
    if (role.value !== ROLE_GUEST) return;
    const guestLimit = currentCompany.value?.planFeature?.guestUser;
    try {
        const resp = await apiRequest("post", `${env.API_MEMBERS}/count`, { query: { roleType: ROLE_GUEST } });
        const used = resp.data?.[0]?.totalCount || 0;
        if (guestLimit !== undefined && guestLimit !== null && used >= guestLimit) {
            role.value = null;
            $toast.error(t("Toast.You_have_reached_the_maximum_limit_of_guest_users"), { position: "top-right" });
        }
    } catch (error) {
        console.error("ERROR in guest seat check: ", error);
    }
}

async function sendInvites() {
    commitEmail();
    errors.email = emails.value.length ? "" : t("Members.err_email");
    errors.role = role.value === null || role.value === "" ? t("Members.err_role") : "";
    if (errors.email || errors.role) return;

    sending.value = true;
    for (const mail of [...emails.value]) {
        // eslint-disable-next-line no-await-in-loop
        const allowed = await canInviteAddress(mail);
        // eslint-disable-next-line no-await-in-loop
        if (allowed) await deliverInvite(mail, designation.value ?? 0, role.value, false);
    }
    listing.value = getCompanyUsers();
    emails.value = [];
    sending.value = false;
}

async function canInviteAddress(mail) {
    try {
        const resp = await apiRequest("post", env.CHECKSENDINVITATION, { companyId: companyId.value, email: mail });
        if (resp.data?.status && resp.data.furtherProceed) return true;
        $toast.warning(resp.data?.statusText || t("Toast.Something_went_wrong_Please_try_again"), { position: "top-right" });
        return false;
    } catch (error) {
        console.error("ERROR in invite pre-check: ", error);
        $toast.error(t("Toast.Something_went_wrong_Please_try_again"), { position: "top-right" });
        return false;
    }
}

async function deliverInvite(mail, userDesignation, userRole, isResend) {
    try {
        const res = await apiRequest('post', env.SEND_INVITATION_EMAIL, {
            companyId: companyId.value,
            companyName: company.value.Cst_CompanyName,
            email: mail,
            designation: userDesignation,
            role: userRole,
            isResend
        });
        const saved = res.data?.data;
        const link = saved ? (res.data.joinLink || inviteLink(saved)) : "";
        if (saved) {
            commit("settings/mutateCompanyUsers", {
                data: { ...saved, _id: saved._id, isCurrentUser: saved.userId === userId.value, requestId: saved._id },
                op: isResend ? "modified" : "added"
            });
            if (link) lastInviteLink.value = link;
        }
        if (res.data?.status) {
            mailFailed.value = null;
            $toast.success(t(`Members.${res.data.statusText}`), { position: "top-right" });
        } else if (saved) {
            mailFailed.value = { email: mail, link };
        } else {
            $toast.error(res.data?.statusText || t("Toast.Something_went_wrong_Please_try_again"), { position: "top-right" });
        }
    } catch (error) {
        console.error("ERROR IN SENDING INVITATION", error);
        $toast.error(t("Toast.Something_went_wrong_Please_try_again"), { position: "top-right" });
    }
}

async function resend(item) {
    await deliverInvite(item.userEmail, item.designation || "", item.roleType, true);
    listing.value = getCompanyUsers();
}

function canChangeRole(item) {
    return canEditRoles.value && item.roleType !== ROLE_OWNER && item.status === 2 && !item.isDelete && !item.isCurrentUser;
}

function canRemove(item) {
    return item.roleType !== ROLE_OWNER && !item.isCurrentUser;
}

async function changeRole(item, roleKey, select) {
    if (item.roleType === roleKey) return;
    const refused = (text) => {
        if (select) select.value = String(item.roleType);
        $toast.error(text || t("Members.role_change_failed"), { position: "top-right" });
    };
    try {
        const response = await apiRequest("put", `${env.API_MEMBERS}`, { id: item.requestId, data: { roleType: roleKey } });
        if (!response.data?.status) {
            refused(response.data?.statusText);
            return;
        }
        if (response.data.data) {
            const saved = response.data.data;
            commit("settings/mutateCompanyUsers", {
                data: { ...saved, _id: saved._id, isCurrentUser: saved.userId === userId.value, requestId: saved._id },
                op: "modified"
            });
        }
        listing.value = listing.value.map((u) => (u.requestId === item.requestId ? { ...u, roleType: roleKey } : u));
        $toast.success(t("Toast.User_role_changed_successfully"), { position: "top-right" });
    } catch (error) {
        refused(error?.response?.data?.statusText);
    }
}

async function removeMember(item) {
    menuFor.value = "";
    const confirmed = await Swal.fire({
        title: t("conformationmsg.are_you_sure"),
        text: `${t("conformationmsg.Are_you_sure_you_want_to_delete")} ${item.Employee_Name || item.userEmail}?`,
        showCancelButton: true,
        icon: "warning",
        customClass: { confirm: 'swal2-deny' },
        cancelButtonText: t("Home.no"),
        confirmButtonText: t("Home.yes")
    });
    if (!confirmed.value) return;

    if (item.status !== 2) {
        await cancelInvitation(item);
        return;
    }

    try {
        const response = await apiRequest("put", `${env.API_MEMBERS}`, {
            id: item.requestId,
            data: { isDelete: true, isTrackerUser: false }
        });
        if (!response.data?.status) return;
        if (response.data.data) {
            const saved = response.data.data;
            commit("settings/mutateCompanyUsers", {
                data: { ...saved, _id: saved._id, isCurrentUser: saved.userId === userId.value, requestId: saved._id },
                op: "modified"
            });
        }
        const resp = await apiRequestWithoutCompnay("put", env.USER_UPATE, {
            userId: item.userId,
            updateObject: { $pull: { AssignCompany: companyId.value } },
            newObj: { returnDocument: "after" }
        });
        commit("settings/mutateUsers", { data: resp.data.data, op: "modified" });
        apiRequest("post", env.REMOVE_USER_NOTIFICATION, { companyId: companyId.value, userId: item.userId })
            .catch((error) => console.error("ERROR in remove-user notification: ", error));
        listing.value = getCompanyUsers();
        $toast.success(t("Toast.User_removed_successfully"), { position: "top-right" });
    } catch (error) {
        console.error("ERROR in remove member: ", error);
    }
}

async function cancelInvitation(item) {
    try {
        const response = await apiRequest("put", `${env.API_MEMBERS}`, { id: item.requestId, data: { status: 3, isDelete: true } });
        if (!response.data?.status) return;
        if (response.data.data) {
            const saved = response.data.data;
            commit("settings/mutateCompanyUsers", {
                data: { ...saved, _id: saved._id, isCurrentUser: saved.userId === userId.value, requestId: saved._id },
                op: "modified"
            });
        }
        listing.value = getCompanyUsers();
        $toast.success(t("Toast.Invitation_cancelled_successfully"), { position: "top-right" });
    } catch (error) {
        console.error("ERROR in cancel invitation: ", error);
    }
}

async function copyLink(link) {
    try {
        await navigator.clipboard.writeText(link);
        $toast.success(t("Members.copied"), { position: "top-right" });
    } catch (error) {
        console.error("ERROR in copy invite link: ", error);
    }
}

async function loadSso() {
    try {
        const body = (await apiRequest("get", env.SSO_CONFIG))?.data;
        ssoConfig.value = body?.status ? body.data : null;
    } catch (error) {
        ssoConfig.value = null;
    }
}

const closeMenus = () => { menuFor.value = ""; };

watch(inviteRoles, (list) => {
    if (role.value === null && list.some((r) => r.key === ROLE_MEMBER)) role.value = ROLE_MEMBER;
}, { immediate: true });

watch(() => getters["settings/companyUsers"], () => { listing.value = getCompanyUsers(); }, { deep: true });

onMounted(() => {
    listing.value = getCompanyUsers();
    fetchConnectedAgents().then((agents) => { connectedAgents.value = agents; });
    toolbarReady.value = !!document.getElementById("top_section");
    document.addEventListener("click", closeMenus);
    loadSso();
});

onBeforeUnmount(() => document.removeEventListener("click", closeMenus));
</script>

<style scoped>
.mbv__admin-only { margin-bottom: var(--sp-6, 12px); }
@import "./style.css";
</style>
