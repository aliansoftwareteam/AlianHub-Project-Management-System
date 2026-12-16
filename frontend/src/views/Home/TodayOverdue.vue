<template>
    <div v-if="allowed" class="ah-page home">
        <HomeSidebar :assigned-count="work.assignedCount.value" @create-project="createProjectOpen = true" />

        <div class="ah-page__main">
            <header class="ah-toolbar">
                <button type="button" class="ah-tbtn ah-tbtn--icon home__sidebar-toggle" :title="$t('Home.show_sidebar')" @click="homeState.sidebarOpen = !homeState.sidebarOpen">
                    <ShellIcon name="sidebar" :size="15" />
                </button>
                <h1 class="ah-toolbar__title">{{ $t('Home.today_overdue') }}</h1>
                <span class="ah-toolbar__date">{{ todayLabel }}</span>
                <div class="ah-toolbar__actions">
                    <StatusChip />
                    <HomeCardsMenu />
                    <div class="ah-pop-anchor" @click.stop>
                        <button type="button" class="ah-tbtn ah-tbtn--primary" :aria-expanded="newOpen" aria-haspopup="menu" @click="newOpen = !newOpen">{{ $t('Home.new') }}</button>
                        <transition name="ah-fade">
                            <div v-if="newOpen" class="ah-pop" role="menu">
                                <button type="button" class="ah-pop__item" role="menuitem" @click="focusAdd"><ShellIcon name="plus" :size="14" /><span>{{ $t('Home.new_task') }}</span></button>
                                <button v-if="canCreateProject" type="button" class="ah-pop__item" role="menuitem" @click="newOpen = false; createProjectOpen = true"><ShellIcon name="projects" :size="14" /><span>{{ $t('Home.new_project') }}</span></button>
                                <button type="button" class="ah-pop__item" role="menuitem" @click="newOpen = false; openPanel('reminders')"><ShellIcon name="reminder" :size="14" /><span>{{ $t('Home.new_reminder') }}</span></button>
                                <AdminOnlyNote v-if="!canCreateProject" what="projects" class="home__admin-only" />
                            </div>
                        </transition>
                    </div>
                    <button type="button" class="ah-tbtn ah-tbtn--icon home__planner-toggle" :class="{ 'is-active': homeState.plannerOpen }" :title="homeState.plannerOpen ? $t('Home.hide_planner') : $t('Home.show_planner')" @click="homeState.plannerOpen = !homeState.plannerOpen">
                        <ShellIcon name="panel" :size="15" />
                    </button>
                </div>
            </header>

            <div class="ah-page__body">
                <div class="ah-page__content ah-scroll home__content">
                    <SetupChecklist
                        v-if="showChecklist && !surfaceOpen"
                        :company-name="companyName"
                        :title="isOwnerOrAdmin ? '' : $t('Home.member_setup_title')"
                        :steps="checklistSteps"
                        :sample="isOwnerOrAdmin && Boolean(sampleProject)"
                        @action="onChecklistAction"
                        @dismiss="dismissChecklist"
                    />
                    <ConfirmationSidebar
                        v-if="confirmRemoveSample"
                        v-model="confirmRemoveSample"
                        :title="$t('Projects.remove_sample')"
                        :message="$t('Projects.remove_sample_confirm')"
                        confirmationString="remove"
                        acceptButtonClass="btn-danger"
                        :acceptButton="$t('Projects.remove_sample')"
                        :showSpinner="onboarding.removingSample.value"
                        @confirm="removeSampleConfirmed"
                    />
                    <HomeWhatNext v-if="shownNext" :next="shownNext" :team="teamWaiting" @act="onNext" />
                    <div class="home__grid">
                        <MyWorkCard
                            ref="myWorkCard"
                            :work="work"
                            :tracking-id="timer.active?.taskId || ''"
                            :first-run="firstRun"
                            :sample-project="sampleProject"
                            :show-add="firstRun || route.query.filter === 'assigned'"
                            :adding="adding"
                            @complete="onComplete"
                            @reopen="onReopen"
                            @open="openTask"
                            @timer="onTimer"
                            @set-date="onSetDate"
                            @add="onAdd"
                            @open-project="goProject"
                        />
                        <div class="home__side">
                            <WaitingOnYouCard v-if="waitingFirst" ref="waitingCard" @hide="hideCard('waiting')" @count="waitingCount = $event" />
                            <AgendaCard :day="agendaDay" :items="agendaItems" :connected="agenda.connected.value" :first-run="firstRun" @shift="shiftAgenda" />
                            <template v-for="id in cardsBelowAgenda" :key="id">
                                <WaitingOnYouCard v-if="id === 'waiting'" ref="waitingCard" @hide="hideCard(id)" @count="waitingCount = $event" />
                                <AssignedCommentsCard v-else-if="id === 'assigned_comments'" @open="openTask" @hide="hideCard(id)" />
                                <StandupCard v-else-if="id === 'standup'" @hide="hideCard(id)" />
                                <RecentsCard v-else-if="id === 'recents'" @open="openTask" @hide="hideCard(id)" />
                                <GoalsCard v-else-if="id === 'goals'" @hide="hideCard(id)" />
                                <HomeCatalogCard v-else :card-key="id" @remove="hideCard(id)" />
                            </template>
                            <section v-if="firstRun && !timer.active" class="hc-card">
                                <div class="hc-personal__title">{{ $t('Home.personal_list') }}</div>
                                <p class="hc-hint hc-personal__hint">{{ $t('Home.personal_hint') }}</p>
                                <router-link class="hc-personal__open" :to="{ name: 'PersonalList', params: { cid: companyId } }">{{ $t('Home.open') }}</router-link>
                            </section>
                            <TimerChip v-if="getters['plugins/timeTrackingOn'] !== false" />
                        </div>
                    </div>
                </div>
                <PlannerPanel
                    v-if="homeState.plannerOpen"
                    class="home__planner"
                    :day="agendaDay"
                    :items="agendaItems"
                    @close="homeState.plannerOpen = false"
                    @select="(d) => agendaDay = d"
                    @schedule="onSchedule"
                    @remove-focus="agenda.removeFocus"
                />
            </div>
        </div>

        <input ref="dateInput" type="date" class="home__date-input" tabindex="-1" aria-hidden="true" @change="onDatePicked" />

        <CreateProjectSidebar
            v-if="createProjectOpen"
            :isActiveCreateSidebar="createProjectOpen"
            @click:closeSidebar="createProjectOpen = false"
            @closeSidebar="createProjectOpen = false"
        />
    </div>
    <div v-else class="ah-denied">{{ $t('Home.access_denied') }}</div>
</template>

<script setup>
import { computed, inject, onMounted, onUnmounted, ref, watch } from "vue";
import moment from "moment";
import { useRoute, useRouter } from "vue-router";
import { useStore } from "vuex";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import AdminOnlyNote from "@/components/molecules/AdminOnlyNote/AdminOnlyNote.vue";
import { openPanel } from "@/components/organisms/Shell/shellState";
import { onTaskClosed, openTask as openTaskPanel, useTaskSequenceSource } from "@/components/organisms/TaskDetailOverlay/useTaskOverlay";
import CreateProjectSidebar from "@/components/organisms/CreateProject/CreateProjectSidebar.vue";
import HomeSidebar from "@/components/molecules/Home/HomeSidebar.vue";
import MyWorkCard from "@/components/molecules/Home/MyWorkCard.vue";
import AgendaCard from "@/components/molecules/Home/AgendaCard.vue";
import AssignedCommentsCard from "@/components/molecules/Home/AssignedCommentsCard.vue";
import PlannerPanel from "@/components/molecules/Home/PlannerPanel.vue";
import TimerChip from "@/components/molecules/Home/TimerChip.vue";
import SetupChecklist from "@/components/molecules/Home/SetupChecklist.vue";
import HomeCardsMenu from "@/components/molecules/Home/HomeCardsMenu.vue";
import HomeWhatNext from "@/components/molecules/Home/HomeWhatNext.vue";
import { NEXT, useWhatNext } from "@/components/molecules/Home/whatNext";
import WaitingOnYouCard from "@/components/molecules/Home/WaitingOnYouCard.vue";
import StandupCard from "@/components/molecules/Home/StandupCard.vue";
import RecentsCard from "@/components/molecules/Home/RecentsCard.vue";
import GoalsCard from "@/components/molecules/Home/GoalsCard.vue";
import HomeCatalogCard from "@/components/molecules/Home/HomeCatalogCard.vue";
import { homeCards, setHomeCardShown, syncHomeCards } from "@/components/molecules/Home/homeCards";
import ConfirmationSidebar from "@/components/molecules/ConfirmationSidebar/ConfirmationSidebar.vue";
import { useOnboardingChecklist } from "@/composable/useOnboardingChecklist";
import { useBlockingSurface } from "@/composable/blockingSurface";
import StatusChip from "@/components/molecules/Home/StatusChip.vue";
import { homeState } from "@/components/molecules/Home/homeState";
import { useMyWork } from "@/components/molecules/Home/useMyWork";
import { useTimer } from "@/components/molecules/Home/useTimer";
import { timeLogFailureKey } from "@/composable/timeLogFailure";
import { useAgenda } from "@/components/molecules/Home/useAgenda";
import { useCustomComposable, useGetterFunctions } from "@/composable";
import "@/components/molecules/Home/style.css";
import "./style.css";

defineOptions({ name: "TodayOverdue" });

const route = useRoute();
const router = useRouter();
const { getters } = useStore();
const { t } = useI18n();
const $toast = useToast();
const { checkPermission } = useCustomComposable();
const { getUser } = useGetterFunctions();
const companyId = inject("$companyId");
const userId = inject("$userId");
const dateFormat = inject("$dateFormat");

const allowed = computed(() => checkPermission("project") !== null && checkPermission("task.task_list") !== null);
const canCreateProject = computed(() => checkPermission("project.project_create") === true);

const work = useMyWork({ companyId, userId, dateFormat });
const { timer, isTracking, start, pause, stop } = useTimer();
const agenda = useAgenda();

const myWorkCard = ref(null);
const dateInput = ref(null);
const newOpen = ref(false);
const createProjectOpen = ref(false);
const adding = ref(false);
const agendaDay = ref(moment());
const pendingDateTask = ref(null);

const todayLabel = computed(() => moment().format("ddd MMM D"));
const projects = computed(() => getters["projectData/projects"]?.data || []);
const companyName = computed(() => getters["settings/selectedCompany"]?.Cst_CompanyName || "");

const onboarding = useOnboardingChecklist({
    openCreateProject: () => { createProjectOpen.value = true; },
    routeVersion: () => route.fullPath
});
const { steps: checklistSteps, show: showChecklist, complete: checklistComplete, isOwnerOrAdmin, dismiss: dismissChecklist, sampleProject } = onboarding;
const surfaceOpen = useBlockingSurface();
const firstRun = computed(() => projects.value.length <= 1 || !checklistComplete.value);
const confirmRemoveSample = ref(false);
watch(() => route.query.filter, (filter) => { if (filter === "assigned" && !isOwnerOrAdmin.value) onboarding.mark("my_work"); }, { immediate: true });

const agendaItems = computed(() => agenda.itemsFor(agendaDay.value, work.mine.value));

const myRecord = computed(() => (getters["users/users"] || []).find((u) => u._id === userId.value));
watch(myRecord, (record) => { if (record) syncHomeCards(userId.value, record.homeCards); }, { immediate: true });

/* Only an account that never arranged Home gets approvals above the agenda; an arranged one keeps the order it had. */
const waitingFirst = computed(() => !homeCards.arranged && homeCards.layout.includes("waiting"));
const cardsBelowAgenda = computed(() => (waitingFirst.value ? homeCards.layout.filter((id) => id !== "waiting") : homeCards.layout));

const waitingCard = ref(null);
const waitingCount = ref(0);
const ownProjects = computed(() => projects.value.filter((p) => p._id !== sampleProject.value?._id && !p.isPersonal && p.deletedStatusKey !== 1));
const projectsLoaded = computed(() => Array.isArray(getters["projectData/projects"]?.data));
const emptyWorkspace = computed(() => projectsLoaded.value && !ownProjects.value.length && !work.openTasks.value.some((task) => task.ProjectID !== sampleProject.value?._id));
const waitingShown = computed(() => (homeCards.layout.includes("waiting") ? waitingCount.value : 0));
const whatsNext = useWhatNext({ work, waiting: waitingShown, empty: emptyWorkspace, canCreateProject, canOpenInbox: computed(() => router.hasRoute("inbox")), sampleProjectId: computed(() => sampleProject.value?._id) });
const teamWaiting = whatsNext.team;
const STARTS = [NEXT.START_PROJECT, NEXT.START_TASK];
/* While the setup card is up it names the one next step, so a second "start here" is not put above it. */
const shownNext = computed(() => {
    const next = whatsNext.next.value;
    return next && showChecklist.value && !surfaceOpen.value && STARTS.includes(next.kind) ? null : next;
});
watch(waitingCount, () => whatsNext.load());

function focusWaiting() {
    const card = [].concat(waitingCard.value || [])[0]?.$el;
    if (!card?.querySelector) return;
    card.scrollIntoView?.({ block: "nearest" });
    card.querySelector(".hwait__actions button")?.focus();
}

function onNext(kind) {
    if (kind === NEXT.APPROVALS || kind === NEXT.TEAM) router.push({ name: "inbox", params: { cid: companyId.value }, query: { tab: "approval" } }).catch(() => {});
    else if (kind === NEXT.WAITING) focusWaiting();
    else if (kind === NEXT.OVERDUE || kind === NEXT.TODAY || kind === NEXT.SOON) myWorkCard.value?.showGroup(kind);
    else if (kind === NEXT.START_PROJECT) createProjectOpen.value = true;
    else myWorkCard.value?.focusAdd();
}

async function hideCard(id) {
    try {
        await setHomeCardShown(id, false);
        $toast.info(t("Home.card_hidden"), { position: "top-right" });
    } catch (error) {
        $toast.error(t("Home.cards_save_failed"), { position: "top-right" });
    }
}

function shiftAgenda(delta) {
    agendaDay.value = delta === 0 ? moment() : moment(agendaDay.value).add(delta, "day");
}

function onChecklistAction(key) {
    if (!onboarding.onAction(key)) confirmRemoveSample.value = true;
}

async function removeSampleConfirmed() {
    try {
        await onboarding.removeSample();
        $toast.success(t("Projects.remove_sample_done"), { position: "top-right" });
    } catch (error) {
        console.error("remove sample failed", error);
        $toast.error(t("Toast.something_went_wrong"), { position: "top-right" });
    } finally {
        confirmRemoveSample.value = false;
    }
}

watch(() => timer.active, (now, before) => {
    if (before && !now) onboarding.mark("log_time");
});

useTaskSequenceSource(computed(() => myWorkCard.value?.$el));
const stopOnTaskClosed = onTaskClosed(() => work.fetchOpen().catch(() => {}));

function openTask(task) {
    openTaskPanel({
        companyId: companyId.value,
        projectId: task.ProjectID,
        sprintId: task.sprintId,
        folderId: task.folderObjId || "",
        taskId: task._id
    });
}
function goProject(project) {
    onboarding.mark("open_project");
    router.push({ name: "Project", params: { cid: companyId.value, id: project._id } });
}

async function onComplete(task) {
    try {
        await work.complete(task);
        onboarding.mark("complete_task");
        $toast.success(t("Home.task_done"), { position: "top-right" });
    } catch (error) {
        console.error("complete failed", error);
        $toast.error(t("Home.task_update_failed"), { position: "top-right" });
    }
}
async function onReopen(task) {
    try {
        await work.reopen(task);
    } catch (error) {
        console.error("reopen failed", error);
        $toast.error(t("Home.task_update_failed"), { position: "top-right" });
    }
}

async function onTimer(task) {
    if (isTracking(task._id)) {
        if (timer.active.running) pause();
        return;
    }
    if (timer.active) {
        const previous = timer.active.taskName;
        try {
            const stopped = await stop({ companyId: companyId.value, userId: userId.value });
            $toast.info(t("Home.timer_switched", { task: previous }), { position: "top-right" });
            if (stopped && !stopped.logged) $toast.info(t("TaskPanel.timer_too_short"), { position: "top-right" });
        } catch (error) {
            console.error("timer stop failed", error);
            $toast.error(t(timeLogFailureKey(error, "Home.timer_log_failed")), { position: "top-right" });
            return;
        }
    }
    try {
        await start(task, work.projectOf(task));
    } catch (error) {
        $toast.error(t(timeLogFailureKey(error, "Time.action_failed")), { position: "top-right" });
    }
}

function onSetDate(task) {
    pendingDateTask.value = task;
    const input = dateInput.value;
    if (!input) return;
    input.value = moment().format("YYYY-MM-DD");
    if (typeof input.showPicker === "function") input.showPicker();
    else input.click();
}
async function onDatePicked(event) {
    const task = pendingDateTask.value;
    const value = event.target.value;
    pendingDateTask.value = null;
    if (!task || !value) return;
    try {
        await work.setDueDate(task, moment(value, "YYYY-MM-DD").endOf("day").toDate());
    } catch (error) {
        console.error("due date failed", error);
        $toast.error(t("Home.task_update_failed"), { position: "top-right" });
    }
}

async function onAdd(name) {
    adding.value = true;
    try {
        await work.addPersonalTask(name, moment().endOf("day").toDate());
        $toast.success(t("Home.task_added"), { position: "top-right" });
    } catch (error) {
        console.error("add failed", error);
        $toast.error(t("Home.task_update_failed"), { position: "top-right" });
    } finally {
        adding.value = false;
    }
}

function focusAdd() {
    newOpen.value = false;
    myWorkCard.value?.focusAdd();
}

async function onSchedule({ taskId, start: begin, end }) {
    const task = work.openTasks.value.find((x) => x._id === taskId);
    if (!task) return;
    try {
        await work.schedule(task, begin.toDate(), end.toDate());
        $toast.success(t("Home.scheduled", { task: task.TaskName, when: begin.format("ddd HH:mm") }), { position: "top-right" });
    } catch (error) {
        console.error("schedule failed", error);
        $toast.error(t("Home.schedule_failed"), { position: "top-right" });
    }
}

const closePops = () => { newOpen.value = false; };
const onVisible = () => {
    if (document.visibilityState !== "visible") return;
    work.fetchOpen().catch(() => {});
    whatsNext.load();
};

onMounted(() => {
    const me = getUser(userId.value, "all") || {};
    if (me.presence) homeState.presence = { ...homeState.presence, ...me.presence };
    work.fetchOpen().catch((error) => console.error("my work failed", error));
    agenda.load().catch(() => {});
    whatsNext.load();
    document.addEventListener("click", closePops);
    document.addEventListener("visibilitychange", onVisible);
});
onUnmounted(() => {
    stopOnTaskClosed();
    document.removeEventListener("click", closePops);
    document.removeEventListener("visibilitychange", onVisible);
});
watch(() => homeState.refreshKey, () => work.fetchOpen().catch(() => {}));
</script>
