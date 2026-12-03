<template>
    <div>
        <div v-if="error" class="in-banner in-banner--danger"><ShellIcon name="alert" :size="15" /><span>{{ error }}</span></div>
        <div v-else-if="!info" class="ah-empty">{{ $t('Instance.loading') }}</div>
        <template v-else>
            <div class="in-grid">
                <section class="ah-card in-card">
                    <div class="in-card__head"><span class="in-card__title">{{ $t('Instance.version_card') }}</span><span class="ah-chip ah-chip--mono">v{{ info.currentVersion }}</span></div>

                    <div v-if="updateInfo && updateInfo.updateAvailable" class="in-banner in-banner--warn">
                        <ShellIcon name="alert" :size="15" />
                        <div>
                            <span>{{ $t('Instance.update_available_v2', { v: updateInfo.latestVersion }) }}</span>
                            <a v-if="updateInfo.releaseUrl" :href="updateInfo.releaseUrl" target="_blank" rel="noopener" class="ah-small">{{ $t('Instance.release_notes') }}</a>
                            <div v-if="updateInfo.changelog" class="ah-small up-changelog">{{ changelogPreview }}</div>
                        </div>
                    </div>
                    <div v-else-if="updateInfo && !updateInfo.updateAvailable && updateInfo.latestVersion" class="in-banner in-banner--ok"><ShellIcon name="check" :size="15" /><span>{{ $t('Instance.up_to_date') }}</span></div>
                    <div v-else-if="updateInfo && updateInfo.error" class="ah-small">{{ $t('Instance.latest_unknown', { err: updateInfo.error }) }}</div>
                    <div v-else-if="info.updateAvailable" class="in-banner in-banner--warn"><ShellIcon name="alert" :size="15" /><span>{{ $t('Instance.update_available', { v: info.latest.version }) }} <a :href="info.latest.url" target="_blank" rel="noopener">{{ $t('Instance.release_notes') }}</a></span></div>
                    <div v-else-if="info.latest && info.latest.version" class="in-banner in-banner--ok"><ShellIcon name="check" :size="15" /><span>{{ $t('Instance.up_to_date') }}</span></div>
                    <div v-else class="ah-small">{{ $t('Instance.latest_unknown', { err: info.latest?.error || '' }) }}</div>

                    <div v-if="isDocker" class="up-docker">
                        <div class="ah-small">{{ $t('Instance.docker_detected') }}</div>
                        <ol class="in-steps">
                            <li v-for="(step, i) in dockerSteps" :key="i"><code v-if="step.cmd" class="ah-mono">{{ step.cmd }}</code><span v-else>{{ step.text }}</span></li>
                        </ol>
                    </div>
                    <template v-else>
                        <div v-if="hasUpdate && !preflightResult" class="in-actions">
                            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy" @click="runPreflight">
                                <span v-if="busy && preflighting" class="ah-spin"></span>{{ $t('Instance.update_now') }}
                            </button>
                            <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :disabled="busy" @click="checkForUpdate">
                                <span v-if="busy && checking" class="ah-spin"></span>{{ $t('Instance.check_now') }}
                            </button>
                        </div>

                        <div v-if="preflightResult" class="up-preflight">
                            <div class="in-card__head"><span class="in-card__title">{{ $t('Instance.preflight_title') }}</span></div>
                            <div v-for="c in preflightResult.checks" :key="c.name" class="up-check" :class="c.ok ? 'up-check--ok' : 'up-check--fail'">
                                <ShellIcon :name="c.ok ? 'check' : 'alert'" :size="14" />
                                <span>{{ $t(`Instance.check_${c.name}`) }}</span>
                                <span v-if="c.detail" class="ah-small ah-mono">{{ c.detail }}</span>
                                <span v-if="c.error" class="ah-small up-check__error">{{ c.error }}</span>
                            </div>
                            <div v-if="preflightResult.processManager" class="ah-small">{{ $t('Instance.process_manager_detected', { pm: preflightResult.processManager }) }}</div>
                            <div class="in-actions">
                                <button v-if="preflightResult.ok" type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy" @click="confirmUpdate">
                                    {{ $t('Instance.confirm_update') }}
                                </button>
                                <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" @click="preflightResult = null">{{ $t('Projects.cancel') }}</button>
                            </div>
                        </div>

                        <div v-if="!hasUpdate" class="up-manual">
                            <ol class="in-steps">
                                <li v-for="(step, i) in manualSteps" :key="i"><code v-if="step.cmd" class="ah-mono">{{ step.cmd }}</code><span v-else>{{ step.text }}</span></li>
                            </ol>
                        </div>
                    </template>
                    <a :href="guide('upgrade')" target="_blank" rel="noopener" class="ah-small">{{ $t('Instance.guide') }}</a>
                </section>

                <section class="ah-card in-card">
                    <div class="in-card__head"><span class="ah-dot" :class="info.migrations.pending.length || info.migrations.failed.length ? 'ah-dot--warn' : 'ah-dot--ok'"></span><span class="in-card__title">{{ $t('Instance.card_migrations') }}</span></div>
                    <dl class="in-kv">
                        <dt>{{ $t('Instance.applied') }}</dt><dd class="ah-mono">{{ info.migrations.applied.length }}</dd>
                        <dt>{{ $t('Instance.pending') }}</dt><dd class="ah-mono">{{ info.migrations.pending.map((m) => m.id).join(', ') || '—' }}</dd>
                        <dt>{{ $t('Instance.auto') }}</dt><dd>{{ info.migrations.auto ? $t('Instance.on') : $t('Instance.off') }}</dd>
                        <dt v-if="info.migrations.error">{{ $t('Instance.error') }}</dt><dd v-if="info.migrations.error" class="ah-mono">{{ info.migrations.error }}</dd>
                    </dl>
                    <div v-for="f in info.migrations.failed" :key="f.id" class="in-banner in-banner--danger"><ShellIcon name="alert" :size="15" /><span><strong class="ah-mono">{{ f.id }}</strong> {{ f.error }}</span></div>
                    <div class="in-actions">
                        <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="busy || !info.migrations.pending.length" @click="runMigrations">
                            <span v-if="busy" class="ah-spin"></span>{{ $t('Instance.run_pending') }}
                        </button>
                        <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :disabled="busy" @click="load">{{ $t('Instance.refresh') }}</button>
                    </div>
                    <table v-if="info.migrations.applied.length" class="in-table">
                        <thead><tr><th>{{ $t('Instance.migration') }}</th><th>{{ $t('Instance.applied_at') }}</th><th>{{ $t('Instance.version_short') }}</th></tr></thead>
                        <tbody>
                            <tr v-for="m in info.migrations.applied" :key="m.id"><td class="ah-mono">{{ m.id }}</td><td>{{ formatWhen(m.appliedAt) }}</td><td class="ah-mono">{{ m.appVersion }}</td></tr>
                        </tbody>
                    </table>
                </section>
            </div>

            <section v-if="updateHistory.length" class="ah-card in-card">
                <div class="in-card__head"><span class="in-card__title">{{ $t('Instance.update_history') }}</span></div>
                <table class="in-table">
                    <thead><tr><th>{{ $t('Instance.from') }}</th><th>{{ $t('Instance.to') }}</th><th>{{ $t('Instance.date') }}</th><th>{{ $t('Instance.status') }}</th></tr></thead>
                    <tbody>
                        <tr v-for="h in updateHistory" :key="h._id">
                            <td class="ah-mono">{{ h.fromVersion }}</td>
                            <td class="ah-mono">{{ h.toVersion }}</td>
                            <td>{{ formatWhen(h.startedAt) }}</td>
                            <td><span class="ah-chip" :class="h.status === 'completed' ? 'ah-chip--ok' : h.status === 'failed' ? 'ah-chip--danger' : 'ah-chip--warn'">{{ h.status }}</span></td>
                        </tr>
                    </tbody>
                </table>
            </section>

            <section v-if="builds.length" class="ah-card in-card" data-test="builds">
                <div class="in-card__head"><span class="in-card__title">{{ $t('Instance.builds_since', { v: sinceVersion }) }}</span></div>
                <span v-if="info.build?.next" class="ah-small" data-test="next-release">{{ $t('Instance.next_release', { v: info.build.next }) }}</span>
                <div v-for="b in visibleBuilds" :key="`${b.build}-${b.commit}`" class="in-release in-build" data-test="build-row">
                    <strong class="ah-mono">{{ b.build }}</strong>
                    <span class="ah-mono">{{ b.version }}</span>
                    <span class="ah-small">{{ b.date }}</span>
                    <a v-if="b.pr" :href="`${repoUrl}/pull/${b.pr}`" target="_blank" rel="noopener" class="ah-small ah-mono" data-test="build-pr">#{{ b.pr }}</a><span v-else></span>
                    <span class="in-build__title">{{ b.title }}</span>
                    <a v-if="b.commit" :href="`${repoUrl}/commit/${b.commit}`" target="_blank" rel="noopener" class="ah-small ah-mono" data-test="build-commit">{{ String(b.commit).slice(0, 8) }}</a>
                </div>
                <div v-if="builds.length > BUILDS_SHOWN" class="in-actions">
                    <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" data-test="builds-toggle" @click="showAllBuilds = !showAllBuilds">
                        {{ showAllBuilds ? $t('Instance.builds_show_fewer') : $t('Instance.builds_show_all', { n: builds.length }) }}
                    </button>
                </div>
            </section>

            <section v-if="info.releases.length" class="ah-card in-card">
                <div class="in-card__head"><span class="in-card__title">{{ $t('Instance.newer_releases', { n: info.releases.length }) }}</span><span v-if="info.upgradeNeedsHands" class="ah-chip ah-chip--warn">{{ $t('Instance.needs_hands') }}</span></div>
                <div v-for="r in info.releases" :key="r.version" class="in-release">
                    <div class="in-card__head"><strong class="ah-mono">v{{ r.version }}</strong><span class="ah-small">{{ r.date }}</span><span v-if="r.selfHost.breaking" class="ah-chip ah-chip--danger">{{ $t('Instance.breaking') }}</span></div>
                    <ul v-if="r.selfHost.notes.length" class="in-notes"><li v-for="(n, i) in r.selfHost.notes" :key="i" v-html="n"></li></ul>
                    <span v-else class="ah-small">{{ $t('Instance.plain_upgrade') }}</span>
                </div>
            </section>
        </template>

        <UpdateProgressModal v-model="showProgress" :updateId="activeUpdateId" ref="progressModal" @done="onUpdateDone" @close="showProgress = false" />
    </div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "vue-toast-notification";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import UpdateProgressModal from "./UpdateProgressModal.vue";
import { useInstanceApi, formatWhen } from "./useInstanceApi";

defineOptions({ name: "InstanceUpgrade" });

const { t } = useI18n();
const $toast = useToast();
const { get, post, message, guide, env } = useInstanceApi();

const BUILDS_SHOWN = 20;
const CHANGELOG_PREVIEW_LEN = 300;

const info = ref(null);
const updateInfo = ref(null);
const updateHistory = ref([]);
const preflightResult = ref(null);
const busy = ref(false);
const checking = ref(false);
const preflighting = ref(false);
const error = ref("");
const showAllBuilds = ref(false);
const showProgress = ref(false);
const activeUpdateId = ref(null);
const progressModal = ref(null);

const builds = computed(() => (Array.isArray(info.value?.buildLog) ? info.value.buildLog : []));
const visibleBuilds = computed(() => (showAllBuilds.value ? builds.value : builds.value.slice(0, BUILDS_SHOWN)));
const sinceVersion = computed(() => info.value?.release || info.value?.build?.release || info.value?.build?.base || "");
const repoUrl = computed(() => (info.value?.build?.repoUrl || env.REPO_URL).replace(/\/+$/, ""));
const isDocker = computed(() => Boolean(info.value?.docker));
const hasUpdate = computed(() => (updateInfo.value?.updateAvailable) || info.value?.updateAvailable);
const targetVersion = computed(() => updateInfo.value?.latestVersion || info.value?.latest?.version || "");
const changelogPreview = computed(() => {
    const cl = updateInfo.value?.changelog || "";
    return cl.length > CHANGELOG_PREVIEW_LEN ? cl.slice(0, CHANGELOG_PREVIEW_LEN) + "…" : cl;
});

const dockerSteps = computed(() => [
    { text: t("Instance.step_backup") },
    { cmd: "docker compose pull" },
    { cmd: "docker compose up -d" },
    { text: t("Instance.step_verify") },
]);

const manualSteps = computed(() => [
    { text: t("Instance.step_backup") },
    { cmd: "git pull && npm ci && (cd frontend && npm ci && npm run build)" },
    { cmd: "npm run migrate && npm start" },
    { text: t("Instance.step_verify") },
]);

async function load() {
    error.value = "";
    try {
        const [upgradeData, historyData] = await Promise.all([
            get(env.INSTANCE_UPGRADE),
            get(env.INSTANCE_UPDATE_HISTORY).catch(() => ({ history: [] })),
        ]);
        info.value = upgradeData;
        updateHistory.value = historyData.history || [];
    } catch (e) {
        error.value = message(e);
    }
}

async function checkForUpdate() {
    busy.value = true;
    checking.value = true;
    try {
        updateInfo.value = await get(env.INSTANCE_UPDATE_CHECK);
    } catch (e) {
        $toast.error(message(e));
    } finally {
        busy.value = false;
        checking.value = false;
    }
}

async function runPreflight() {
    if (!targetVersion.value) return;
    busy.value = true;
    preflighting.value = true;
    try {
        preflightResult.value = await post(env.INSTANCE_UPDATE_PREFLIGHT, {
            version: targetVersion.value,
            minNodeVersion: updateInfo.value?.minNodeVersion || null,
        });
    } catch (e) {
        $toast.error(message(e));
    } finally {
        busy.value = false;
        preflighting.value = false;
    }
}

async function confirmUpdate() {
    busy.value = true;
    try {
        await post(env.INSTANCE_UPDATE_EXECUTE, {
            version: targetVersion.value,
            minNodeVersion: updateInfo.value?.minNodeVersion || null,
        });
        showProgress.value = true;
        preflightResult.value = null;
    } catch (e) {
        $toast.error(message(e));
    } finally {
        busy.value = false;
    }
}

function onUpdateDone(status) {
    if (status === "completed") {
        $toast.success(t("Instance.update_complete_toast"));
        load();
    }
}

async function runMigrations() {
    busy.value = true;
    try {
        const data = await post(env.INSTANCE_MIGRATIONS_RUN);
        $toast[data.failed ? "error" : "success"](data.failed ? `${data.failed.id}: ${data.failed.error}` : t("Instance.migrations_done", { n: data.applied.length }));
        await load();
    } catch (e) {
        $toast.error(message(e));
    } finally {
        busy.value = false;
    }
}

onMounted(() => {
    load();
    checkForUpdate();
});
</script>

<style scoped>
.in-steps { margin: 4px 0 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; font: var(--text-small); color: var(--ink); }
.in-steps code { padding: 2px 6px; border-radius: 4px; background: var(--surface-hover); }
.in-release { padding: 10px 0; border-top: 1px solid var(--hairline); display: flex; flex-direction: column; gap: 6px; }
.in-build { display: grid; grid-template-columns: 3ch minmax(0, auto) auto 5ch minmax(0, 1fr) auto; align-items: baseline; column-gap: 10px; padding: 6px 0; }
.in-build__title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: var(--text-small); color: var(--ink); }
.in-notes { margin: 0; padding-left: 18px; font: var(--text-body); color: var(--ink); }
.up-changelog { margin-top: 4px; white-space: pre-line; max-height: 100px; overflow: auto; }
.up-docker { margin-top: 8px; }
.up-manual { margin-top: 8px; }
.up-preflight { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }
.up-check { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 6px; font: var(--text-body); color: var(--ink); }
.up-check--ok { color: var(--positive); }
.up-check--fail { color: var(--negative); background: var(--surface-hover); }
.up-check__error { color: var(--negative); }
</style>
