<template>
    <div ref="root" class="land__composer ask-composer" :class="{ 'land__composer--off': !providerReady }">
        <div v-if="projectName || composer.skill.value || composer.chips.value.length" class="ask-chips">
            <span v-if="projectName" class="ah-chip ah-chip--brand ask-chip ask-chip--named" :title="$t('AiLanding.ctl_scope_label')" data-test="ask-scope-chip">
                <ShellIcon name="projects" :size="12" />{{ projectName }}
                <button type="button" class="ask-chip__x" :aria-label="$t('Ask.chip_remove', { name: projectName })" @click="projectId = ''"><ShellIcon name="x" :size="11" /></button>
            </span>
            <span v-if="composer.skill.value" class="ah-chip ah-chip--brand ask-chip ask-chip--named" data-test="ask-skill-chip">
                <ShellIcon name="docs" :size="12" />{{ composer.skill.value.name }}
                <button type="button" class="ask-chip__x" :aria-label="$t('Ask.chip_remove', { name: composer.skill.value.name })" @click="composer.clearSkill()"><ShellIcon name="x" :size="11" /></button>
            </span>
            <span v-for="chip in composer.chips.value" :key="`${chip.kind}-${chip.id}`" class="ah-chip ah-chip--brand ask-chip ask-chip--named" :title="$t(MENTION_KIND_LOOK[chip.kind].label)" data-test="ask-context-chip">
                <ShellIcon :name="mentionIcon(chip.kind)" :size="12" />{{ chip.title }}
                <button type="button" class="ask-chip__x" :aria-label="$t('Ask.chip_remove', { name: chip.title })" data-test="ask-context-remove" @click="composer.removeChip(chip)"><ShellIcon name="x" :size="11" /></button>
            </span>
        </div>
        <label class="ah-sr-only" for="land-q">{{ $t('AiLanding.question_label') }}</label>
        <div class="ask-input" :class="{ 'is-marked': marked }">
            <div v-if="marked" ref="mirror" class="land__input ask-input__mirror" aria-hidden="true" data-test="ask-input-mirror"><template v-for="(part, at) in parts" :key="at"><span v-if="part.named" class="ask-input__named" :class="[part.joinedBefore && `is-before-${part.joinedBefore}`, part.joinedAfter && `is-after-${part.joinedAfter}`]">{{ part.text }}</span><template v-else>{{ part.text }}</template></template>&#8203;</div>
            <textarea
                id="land-q"
                :aria-keyshortcuts="ariaKeyShortcuts('ask-focus')"
                ref="box"
                v-model="question"
                class="land__input"
                :placeholder="followUp ? $t('Ask.follow_up_placeholder') : $t('Ask.composer_placeholder')"
                aria-autocomplete="list"
                :aria-controls="composer.menu.kind ? MENU_ID : undefined"
                :aria-activedescendant="composer.activeId.value || undefined"
                @input="onType"
                @scroll="align"
                @keydown="onKeydown"
                @blur="composer.close"
            ></textarea>
        </div>
        <AskComposerMenu
            v-if="composer.menu.kind"
            :id="MENU_ID"
            :kind="composer.menu.kind"
            :items="composer.menu.items"
            :groups="composer.menu.groups"
            :active="composer.menu.active"
            :searching="composer.menu.searching"
            :loading="skillsLoading"
            @pick="composer.pick"
            @hover="composer.hover"
        />

        <div class="land__controls" @keydown.esc="closePopByKey">
            <div class="ask-composer__group">
                <span class="land__pop-wrap" @pointerenter="hoverPop('add', $event)" @pointerleave="leavePop('add', $event)">
                    <button
                        type="button"
                        class="land__ctl ask-composer__icon"
                        :class="{ 'is-on': pop === 'add' }"
                        :aria-label="$t('Ask.add_menu')"
                        :title="$t('Ask.add_menu')"
                        :aria-expanded="pop === 'add' ? 'true' : 'false'"
                        data-test="ask-add"
                        @click="clickPop('add')"
                    >
                        <ShellIcon name="plus" :size="14" />
                    </button>
                    <div v-show="pop === 'add'" class="land__pop ask-composer__add" :style="popFit">
                        <div class="ask-composer__sub" @pointerenter="hoverScope" @pointerleave="closeScopeSoon">
                            <button
                                type="button"
                                class="ask-composer__item ask-composer__scope"
                                :class="{ 'is-open': scopeOpen }"
                                aria-haspopup="menu"
                                :aria-expanded="scopeOpen ? 'true' : 'false'"
                                :title="$t('AiLanding.ctl_scope_label')"
                                data-test="ask-scope-open"
                                @click="toggleScope"
                                @keydown.right.prevent="openScope(true)"
                            >
                                <ShellIcon name="projects" :size="13" />
                                <span class="ask-composer__scope-name">{{ projectName || $t('AiLanding.ctl_scope_all') }}</span>
                                <ShellIcon name="chevronRight" :size="12" class="ask-composer__chevron" />
                            </button>
                            <div v-if="scopeOpen" ref="scopeMenu" class="land__pop ask-composer__projects ask-composer__sublist ask-menu--skills" :style="scopeFit" role="menu" :aria-label="$t('AiLanding.ctl_scope_label')" @keydown.left.prevent="backToScope" @keydown.esc.stop="backToScope">
                                <button
                                    v-for="option in scopeOptions"
                                    :key="option.id || 'all'"
                                    type="button"
                                    role="menuitemradio"
                                    class="ask-menu__item"
                                    :aria-checked="projectId === option.id ? 'true' : 'false'"
                                    :data-id="option.id"
                                    data-test="ask-scope-option"
                                    @click="pickScope(option.id)"
                                    @keydown.down.prevent="stepScope($event, 1)"
                                    @keydown.up.prevent="stepScope($event, -1)"
                                >
                                    <span class="ask-menu__title">{{ option.name }}</span>
                                    <ShellIcon v-if="projectId === option.id" name="check" :size="13" class="ask-composer__check" />
                                </button>
                            </div>
                        </div>
                        <button type="button" class="ask-composer__item" data-test="ask-add-mention" @click="startMention">
                            <ShellIcon name="link" :size="13" />{{ $t('Ask.add_mention') }}
                        </button>
                        <div class="ask-composer__sub" @pointerenter="hoverSkills" @pointerleave="closeSkillsSoon">
                            <button
                                type="button"
                                class="ask-composer__item ask-composer__scope"
                                :class="{ 'is-open': skillsOpen }"
                                aria-haspopup="menu"
                                :aria-expanded="skillsOpen ? 'true' : 'false'"
                                data-test="ask-add-skills"
                                @click="toggleSkills"
                                @keydown.right.prevent="openSkills(true)"
                            >
                                <ShellIcon name="docs" :size="13" />
                                <span class="ask-composer__scope-name">{{ $t('AiLanding.ctl_skills') }}</span>
                                <ShellIcon name="chevronRight" :size="12" class="ask-composer__chevron" />
                            </button>
                            <AskSkillTip :tip="skillTip" />
                            <div v-if="skillsOpen" ref="skillsMenu" class="land__pop ask-composer__projects ask-composer__sublist ask-composer__skills ask-menu--skills" :style="skillsFit" role="menu" :aria-label="$t('AiLanding.ctl_skills')" data-test="ask-skill-list" @scroll="hideSkillTip" @keydown.left.prevent="backToSkills" @keydown.esc.stop="backToSkills">
                                <p v-if="!skillList.length" class="land__pop-note" data-test="ask-skill-none">{{ skillsLoading ? $t('AiLanding.skills_loading') : $t('AiLanding.skills_none') }}</p>
                                <button
                                    v-for="item in skillList"
                                    :key="item.key"
                                    type="button"
                                    role="menuitem"
                                    class="ask-menu__item"
                                    :aria-description="item.description || undefined"
                                    data-test="ask-skill-option"
                                    @pointerenter="tipFor($event, item)"
                                    @pointerleave="hideSkillTip"
                                    @focus="tipFor($event, item)"
                                    @blur="hideSkillTip"
                                    @click="useSkill(item)"
                                    @keydown.down.prevent="stepSkill($event, 1)"
                                    @keydown.up.prevent="stepSkill($event, -1)"
                                >
                                    <span class="ask-menu__title">{{ item.name }}</span>
                                </button>
                            </div>
                        </div>
                        <div class="ask-composer__sep" role="separator"></div>
                        <button type="button" class="ask-composer__item" :aria-keyshortcuts="ariaKeyShortcuts('ask-new-thread')" data-test="ask-add-new-thread" @click="newThread">
                            <ShellIcon name="edit" :size="13" />{{ $t('Ask.new_thread') }}<KeyHint shortcut="ask-new-thread" />
                        </button>
                    </div>
                </span>
            </div>

            <span class="land__pop-wrap ask-composer__mode-pick">
                <button type="button" class="land__ctl" :class="{ 'is-on': pop === 'mode' }" :aria-expanded="pop === 'mode' ? 'true' : 'false'" data-test="ask-mode-pick" @click="toggle('mode')">
                    <span class="ah-sr-only">{{ $t('Ask.mode_label') }}: </span>{{ $t(modeLook.label) }}<ShellIcon name="chevronDown" :size="11" />
                </button>
                <div v-if="pop === 'mode'" class="land__pop ask-composer__modes-menu" :style="popFit" role="menu" :aria-label="$t('Ask.mode_label')">
                    <button
                        v-for="option in MODES"
                        :key="option.key"
                        type="button"
                        role="menuitemradio"
                        class="ask-composer__item"
                        :aria-checked="mode === option.key ? 'true' : 'false'"
                        :data-test="`ask-mode-pick-${option.key}`"
                        @click="pickMode(option.key)"
                    >
                        <span class="ask-composer__scope-name">
                            <strong>{{ $t(option.label) }}</strong>
                            <span v-if="option.hint" class="ask-composer__hint">{{ $t(option.hint) }}</span>
                        </span>
                        <ShellIcon v-if="mode === option.key" name="check" :size="13" class="ask-composer__check" />
                    </button>
                </div>
            </span>

            <div class="ah-tabs ask-composer__modes" role="group" :aria-label="$t('Ask.mode_label')">
                <button type="button" class="ah-tab" :class="{ 'is-active': mode === 'ask' }" :aria-pressed="mode === 'ask'" data-test="ask-mode-ask" @click="mode = 'ask'">{{ $t('AiLanding.tab_ask') }}</button>
                <button type="button" class="ah-tab" :class="{ 'is-active': mode === 'research' }" :aria-pressed="mode === 'research'" :title="$t('AiLanding.ctl_depth_hint')" data-test="ask-research-toggle" @click="mode = 'research'">{{ $t('AiLanding.ctl_depth') }}</button>
                <button type="button" class="ah-tab" :class="{ 'is-active': mode === 'plan' }" :aria-pressed="mode === 'plan'" :title="$t('Ask.plan_hint')" data-test="ask-plan-toggle" @click="mode = 'plan'">{{ $t('Ask.plan_toggle') }}</button>
            </div>

            <span class="land__spacer"></span>

            <div class="ask-composer__group ask-composer__end">
                <span class="land__pop-wrap" @pointerenter="hoverPop('models', $event)" @pointerleave="leavePop('models', $event)">
                    <button type="button" class="land__ctl ask-composer__model" :class="{ 'is-on': pop === 'models', 'land__ctl--warn': !modelReady }" :aria-expanded="pop === 'models' ? 'true' : 'false'" data-test="ask-model" @click="clickPop('models')">
                        <ShellIcon name="ai" :size="13" /><span class="ask-composer__label">{{ modelChip }}</span><ShellIcon name="chevronDown" :size="11" class="ask-composer__caret" />
                    </button>
                    <div v-if="pop === 'models'" class="land__pop ask-composer__pop-end" :style="popFit">
                        <span class="ah-label">{{ $t('AiLanding.models_title') }}</span>
                        <p v-if="!models.length" class="land__pop-note">{{ $t('AiLanding.models_none') }}</p>
                        <div v-if="models.length" class="ask-composer__models ah-scroll" data-test="ask-model-list">
                            <div v-for="model in models" :key="model.model" class="land__pop-row">
                                <span>
                                    <strong>{{ model.model }}</strong><br />
                                    <span>{{ model.priced ? $t('AiLanding.model_priced', { usdIn: model.inputUsdPerMillion, usdOut: model.outputUsdPerMillion }) : $t('AiLanding.model_unpriced') }}</span>
                                </span>
                                <span class="land__pop-reach ah-mono">{{ model.tier }}</span>
                            </div>
                        </div>
                        <p class="land__pop-note">{{ $t('AiLanding.models_note') }}</p>
                        <router-link v-if="canManage" class="ah-btn ah-btn--secondary ah-btn--sm" :to="{ name: 'RoutingPolicy', params: { cid: companyId } }">{{ $t('AiLanding.models_open_policy') }}</router-link>
                    </div>
                </span>

                <button
                    type="button"
                    class="land__ctl ask-composer__icon"
                    :disabled="listening || transcribing"
                    :aria-label="transcribing ? $t('AiLanding.transcribing') : $t('AiLanding.ctl_voice')"
                    :title="transcribing ? $t('AiLanding.transcribing') : $t('AiLanding.ctl_voice')"
                    @click="recorder && recorder.start()"
                >
                    <ShellIcon name="mic" :size="14" />
                </button>

                <button v-if="streaming" type="button" class="ah-btn ah-btn--secondary ah-btn--sm ask-composer__submit" data-test="ask-stop" @click="$emit('stop')">
                    <ShellIcon name="stop" :size="13" /><span class="ask-composer__label">{{ $t('Ask.stop') }}</span>
                </button>
                <button v-else type="button" class="ah-btn ah-btn--primary ah-btn--sm ask-composer__submit" data-test="ask-send" :disabled="!question.trim()" @click="$emit('submit')">
                    <ShellIcon name="send" :size="14" class="ask-composer__send-icon" /><span class="ask-composer__label">{{ { research: $t('AiLanding.send_research'), plan: $t('Ask.plan_send') }[mode] || $t('AiLanding.send') }}</span>
                </button>
            </div>
        </div>

        <MainChatRecorder ref="recorder" @recorded="onRecorded" @active="listening = $event" />
    </div>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { apiRequest } from "@/services";
import * as env from "@/config/env";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import KeyHint from "@/components/atom/KeyHint/KeyHint.vue";
import AskSkillTip from "./AskSkillTip.vue";
import { useSkillTip } from "./useSkillTip";
import { ariaKeyShortcuts } from "@/composable/shortcuts";
import MainChatRecorder from "@/components/organisms/MainChat/MainChatRecorder.vue";
import AskComposerMenu from "./AskComposerMenu.vue";
import { MENU_ID } from "./useAskComposer";
import { MENTION_KIND_LOOK, mentionIcon } from "./askMentionLook";
import { reasonOf } from "./useAgents";
import { namedParts, withNeighbours } from "./askHighlight";
import { byMouse } from "./askPointer";

defineOptions({ name: "AskComposer" });

const props = defineProps({
    composer: { type: Object, required: true },
    projects: { type: Array, default: () => [] },
    reach: { type: Array, default: () => [] },
    total: { type: Number, default: 0 },
    models: { type: Array, default: () => [] },
    providerReady: { type: Boolean, default: true },
    canManage: { type: Boolean, default: false },
    followUp: { type: Boolean, default: false },
    streaming: { type: Boolean, default: false },
    skillsLoading: { type: Boolean, default: false }
});
const emit = defineEmits(["submit", "stop", "error", "new"]);

const question = defineModel("question", { type: String, default: "" });
const mode = defineModel("mode", { type: String, default: "ask" });
const projectId = defineModel("projectId", { type: String, default: "" });

const { t } = useI18n();
const companyId = inject("$companyId");
const root = ref(null);
const box = ref(null);
const pop = ref("");
const listening = ref(false);
const transcribing = ref(false);
const recorder = ref(null);

const scopeOpen = ref(false);
const scopeMenu = ref(null);
let scopeTimer = null;
const SCOPE_CLOSE_MS = 200;

const scopeOptions = computed(() => [{ id: "", name: t("AiLanding.ctl_scope_all") }, ...props.projects.map((project) => ({ id: project.id, name: project.name }))]);

const wide = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(min-width: 768px)").matches;
const scopeFit = ref({});
const skillsFit = ref({});
const SUBMENU_MAX = 320;
const SUBMENU_MIN = 120;

/* A list beside the + menu opens level with its row, as tall as the room below allows; with more room above than
 * below it opens upward instead. Left to its full height it ran past the bottom of the page, which made the page
 * scroll and pushed the chat box up. The room is the scrolling area of the page, not only the window. */
const fitSubmenu = (menu, rowSelector, target) => {
    const row = root.value && root.value.querySelector(rowSelector);
    if (!wide() || !menu || !row) {
        target.value = {};
        return;
    }
    const area = root.value.closest(".ask-body");
    const bounds = area ? area.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const floor = Math.min(window.innerHeight, bounds.bottom) - 8;
    const ceiling = Math.max(0, bounds.top) + 8;
    const at = row.getBoundingClientRect();
    const below = floor - at.top;
    const above = at.bottom - ceiling;
    const size = (room) => Math.max(SUBMENU_MIN, Math.min(SUBMENU_MAX, Math.floor(room)));
    target.value = below >= Math.min(SUBMENU_MAX, 220) || below >= above
        ? { maxHeight: `${size(below)}px` }
        : { top: "auto", bottom: "calc(-1 * var(--sp-2))", maxHeight: `${size(above)}px` };
};

const openScope = async (focusFirst = false) => {
    clearTimeout(scopeTimer);
    scopeOpen.value = true;
    await nextTick();
    fitSubmenu(scopeMenu.value, '[data-test="ask-scope-open"]', scopeFit);
    if (focusFirst !== true) return;
    const chosen = scopeMenu.value && scopeMenu.value.querySelector('[aria-checked="true"]');
    if (chosen) chosen.focus();
};
const toggleScope = () => (scopeOpen.value ? (scopeOpen.value = false) : openScope());
const hoverScope = (event) => { if (byMouse(event)) openScope(); };
// The pointer crosses a small gap on its way to the list, so it closes only once the pointer has left both.
const closeScopeSoon = (event) => {
    if (!byMouse(event)) return;
    clearTimeout(scopeTimer);
    scopeTimer = setTimeout(() => { scopeOpen.value = false; }, SCOPE_CLOSE_MS);
};
const backToScope = async () => {
    scopeOpen.value = false;
    await nextTick();
    const row = root.value && root.value.querySelector('[data-test="ask-scope-open"]');
    if (row) row.focus();
};
const stepScope = (event, step) => {
    const rows = [...event.currentTarget.parentElement.querySelectorAll('[role="menuitemradio"]')];
    const next = rows[(rows.indexOf(event.currentTarget) + step + rows.length) % rows.length];
    if (next) next.focus();
};
const pickScope = (id) => {
    projectId.value = id;
    scopeOpen.value = false;
    pop.value = "";
    nextTick(() => box.value && box.value.focus());
};
watch(pop, (open) => { if (open !== "add") scopeOpen.value = false; });
onBeforeUnmount(() => clearTimeout(scopeTimer));

// The Skills list opens beside the + menu the way the project list does, and one list at a time.
const skillsOpen = ref(false);
const skillsMenu = ref(null);
let skillsTimer = null;
const skillList = computed(() => props.reach.filter((item) => item && item.key));
const { tip: skillTip, show: showSkillTip, hide: hideSkillTip } = useSkillTip();
// The skill under the pointer or the focus shows its description beside the list.
const tipFor = (event, item) => showSkillTip(event.currentTarget, skillsMenu.value, item.description);

const openSkills = async (focusFirst = false) => {
    clearTimeout(skillsTimer);
    scopeOpen.value = false;
    // Asks again when the list is empty, so a failed load does not leave this one empty either.
    if (!skillsOpen.value) props.composer.needSkills();
    skillsOpen.value = true;
    await nextTick();
    fitSubmenu(skillsMenu.value, '[data-test="ask-add-skills"]', skillsFit);
    if (focusFirst !== true) return;
    const first = skillsMenu.value && skillsMenu.value.querySelector('[role="menuitem"]');
    if (first) first.focus();
};
const hoverSkills = (event) => { if (byMouse(event)) openSkills(); };
const closeSkillsSoon = (event) => {
    if (!byMouse(event)) return;
    clearTimeout(skillsTimer);
    skillsTimer = setTimeout(() => { skillsOpen.value = false; }, SCOPE_CLOSE_MS);
};
const toggleSkills = () => (skillsOpen.value ? (skillsOpen.value = false) : openSkills());
const backToSkills = async () => {
    skillsOpen.value = false;
    await nextTick();
    const row = root.value && root.value.querySelector('[data-test="ask-add-skills"]');
    if (row) row.focus();
};
const stepSkill = (event, step) => {
    const rows = [...event.currentTarget.parentElement.querySelectorAll('[role="menuitem"]')];
    const next = rows[(rows.indexOf(event.currentTarget) + step + rows.length) % rows.length];
    if (next) next.focus();
};
const useSkill = (item) => {
    hideSkillTip();
    skillsOpen.value = false;
    pop.value = "";
    props.composer.chooseSkill({ key: item.key, name: item.name });
};
watch(pop, (open) => { if (open !== "add") skillsOpen.value = false; });
watch(scopeOpen, (open) => { if (open) skillsOpen.value = false; });
watch(skillsOpen, (open) => { if (!open) hideSkillTip(); });
onBeforeUnmount(() => clearTimeout(skillsTimer));

const projectName = computed(() => (props.projects.find((p) => p.id === projectId.value) || {}).name || "");

/* A model the pricing table does not cover is refused by name when an agent run starts
 * (Agents/runs canStart), so the model chip warns. Asking still sends: the server says
 * whether it will answer, and a missing price never hides the screen. */
const unpriced = computed(() => props.providerReady && props.models.length > 0 && !props.models.some((m) => m.priced));
const modelReady = computed(() => props.providerReady && !unpriced.value);

const modelChip = computed(() => {
    if (!props.providerReady) return t("AiLanding.no_model_chip");
    if (unpriced.value) return t("AiLanding.unpriced_chip");
    return t("AiLanding.ctl_model");
});

const toggle = (which) => {
    const open = pop.value === which;
    pop.value = open ? "" : which;
};

// The + and Model lists open on hover and close when the mouse leaves; a click keeps one open until a click elsewhere.
const HOVER_CLOSE_MS = 250;
const family = (which) => [which];
let popPinned = false;
let popTimer = null;
const hoverPop = (which, event) => {
    clearTimeout(popTimer);
    if (!byMouse(event) || family(which).includes(pop.value) || (popPinned && pop.value)) return;
    pop.value = which;
};
const leavePop = (which, event) => {
    clearTimeout(popTimer);
    if (popPinned || !byMouse(event)) return;
    popTimer = setTimeout(() => { if (!popPinned && family(which).includes(pop.value)) pop.value = ""; }, HOVER_CLOSE_MS);
};
const clickPop = (which) => {
    clearTimeout(popTimer);
    const open = family(which).includes(pop.value);
    if (open && !popPinned && pop.value === which) {
        popPinned = true;
        return;
    }
    popPinned = !open;
    toggle(which);
};
watch(pop, (open) => { if (!open) popPinned = false; });

/* On a phone a list spans the composer's width and opens on the side with more room, held between the sticky Ask
 * toolbar and the bottom tab bar so no row is hidden behind either. */
const popFit = ref({});
const shown = (selector) => {
    const el = document.querySelector(selector);
    return el && el.getClientRects().length ? el.getBoundingClientRect() : null;
};
const fitPop = async () => {
    await nextTick();
    if (!pop.value || wide() || !root.value) {
        popFit.value = {};
        return;
    }
    const area = root.value.closest(".ask-body");
    const bounds = area ? area.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const toolbar = shown(".ask-toolbar");
    const tabbar = shown(".ah-tabbar");
    const ceiling = Math.max(0, bounds.top, toolbar ? toolbar.bottom : 0);
    const floor = Math.min(window.innerHeight, bounds.bottom, tabbar ? tabbar.top : window.innerHeight);
    const at = root.value.getBoundingClientRect();
    const above = at.top - ceiling - 8;
    const below = floor - at.bottom - 8;
    popFit.value = above >= below
        ? { maxHeight: `${Math.floor(above)}px` }
        : { top: "100%", bottom: "auto", maxHeight: `${Math.floor(below)}px` };
};
watch(pop, fitPop);
onBeforeUnmount(() => clearTimeout(popTimer));

// On a phone the three modes are one button that opens this list, so the controls fit on one row.
const MODES = Object.freeze([
    { key: "ask", label: "AiLanding.tab_ask" },
    { key: "research", label: "AiLanding.ctl_depth", hint: "AiLanding.ctl_depth_hint" },
    { key: "plan", label: "Ask.plan_toggle", hint: "Ask.plan_hint" }
]);
const modeLook = computed(() => MODES.find((option) => option.key === mode.value) || MODES[0]);
const pickMode = (key) => {
    mode.value = key;
    pop.value = "";
    nextTick(() => box.value && box.value.focus());
};

const closeOutside = (event) => {
    const target = event.target;
    if (!pop.value || (target.closest && target.closest(".land__pop-wrap") && root.value.contains(target))) return;
    pop.value = "";
};
onMounted(() => document.addEventListener("click", closeOutside, true));
onBeforeUnmount(() => document.removeEventListener("click", closeOutside, true));

// Esc that closes a popover is spent there, so it does not also stop the answer being written.
const closePopByKey = (event) => {
    if (!pop.value) return;
    pop.value = "";
    event.preventDefault();
};

const newThread = () => {
    pop.value = "";
    emit("new");
};

const startMention = async () => {
    pop.value = "";
    const el = box.value;
    const text = question.value;
    const at = el && Number.isInteger(el.selectionStart) ? el.selectionStart : text.length;
    const head = text.slice(0, at);
    const mark = head && !/\s$/.test(head) ? " @" : "@";
    question.value = `${head}${mark}${text.slice(at)}`;
    await nextTick();
    if (!box.value) return;
    box.value.focus();
    box.value.setSelectionRange(at + mark.length, at + mark.length);
    props.composer.onInput();
};

/* The text as the box holds it now: v-model waits for an input method to finish a word, which would leave that word unseen. */
const typed = ref(question.value);
const mirror = ref(null);
const parts = computed(() => withNeighbours(namedParts(typed.value, [...props.composer.chips.value, ...(props.composer.skill.value ? [{ title: props.composer.skill.value.name }] : [])])));
const marked = computed(() => parts.value.some((part) => part.named));

const align = () => {
    const el = box.value;
    const copy = mirror.value;
    if (!el || !copy) return;
    copy.style.paddingRight = `${el.offsetWidth - el.clientWidth}px`;
    copy.scrollTop = el.scrollTop;
};

watch(question, (value) => { typed.value = value; });
watch(parts, align, { flush: "post" });

const onType = (event) => {
    typed.value = event.target.value;
    props.composer.onInput(event);
};

const onKeydown = (event) => {
    if (props.composer.onKeydown(event)) return;
    if (event.key !== "Enter" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    event.preventDefault();
    emit("submit");
};

const onRecorded = async (file) => {
    transcribing.value = true;
    emit("error", "");
    try {
        const form = new FormData();
        form.append("file", file);
        const res = await apiRequest("post", env.AI_TRANSCRIBE, form, "form");
        const text = res?.data?.status && typeof res.data.data?.text === "string" ? res.data.data.text.trim() : "";
        if (!text) { emit("error", res?.data?.statusText || t("AiLanding.transcribe_failed")); return; }
        question.value = question.value ? `${question.value} ${text}` : text;
    } catch (e) {
        emit("error", reasonOf(e, "AiLanding.transcribe_failed"));
    } finally {
        transcribing.value = false;
    }
};

defineExpose({ box });
</script>

<style>
.ask-composer { position: relative; }
.ask-input { position: relative; display: flex; flex-direction: column; }
/* The textarea and the highlight layer under it share this left padding, so a name at the start of the question has
 * room for its highlight instead of having it cut off at the edge, and the cursor stays under the letters. */
.ask-input .land__input { box-sizing: border-box; padding-left: 8px; }
.ask-input.is-marked textarea { position: relative; color: transparent; caret-color: var(--ink); }
.ask-input.is-marked textarea::selection { background: color-mix(in srgb, var(--brand) 25%, transparent); color: transparent; }
.ask-input .ask-input__mirror { position: absolute; inset: 0; min-height: 0; overflow: hidden; white-space: pre-wrap; overflow-wrap: break-word; pointer-events: none; }
/* This copy sits under the textarea, so a letter must stay where the textarea draws it: the room a name gets on each
 * side is taken back by the same negative margin, and the box is never cloned across a line break, so the two stay
 * equal on every line. One space is only about 3px, so a side may take no more than the space beside it allows, or
 * the box paints over the next word: w = a word (or punctuation) there, n = another name sharing the gap, the number
 * is the spaces. A single space is about 3.3px, so 2.5px leaves about 1px before the next letter. Where nothing is
 * beside it, or a line breaks, it takes the full 6px. Above and below the text there is no such limit. */
.ask-input__named { --room-start: 6px; --room-end: 6px; margin: 0 calc(-1 * var(--room-end)) 0 calc(-1 * var(--room-start)); padding: 2px var(--room-end) 2px var(--room-start); border-radius: 6px; background: var(--brand-tint); box-shadow: inset 0 -2px 0 var(--brand-border); color: var(--brand); -webkit-text-stroke: 0.3px currentColor; }
.ask-input__named.is-before-w0 { --room-start: 1px; }
.ask-input__named.is-before-w1 { --room-start: 2.5px; }
.ask-input__named.is-before-n1 { --room-start: 1px; }
.ask-input__named.is-before-n2 { --room-start: 2.5px; }
.ask-input__named.is-after-w0 { --room-end: 1px; }
.ask-input__named.is-after-w1 { --room-end: 2.5px; }
.ask-input__named.is-after-n1 { --room-end: 1px; }
.ask-input__named.is-after-n2 { --room-end: 2.5px; }
.ask-composer .ask-menu { position: absolute; z-index: 7; top: calc(100% + var(--sp-2)); right: 0; left: 0; max-height: min(320px, 40vh); margin: 0; }
.ask-composer__group { display: flex; align-items: center; gap: var(--sp-2); min-width: 0; }
.ask-composer__icon { width: 28px; padding: 0; justify-content: center; }
.ask-composer__add { width: 260px; padding: var(--sp-2); gap: var(--sp-1); }
.ask-composer__sub { position: relative; display: flex; flex-direction: column; }
.ask-composer__scope.is-open { background: var(--surface-hover); }
.ask-composer__scope-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ask-composer__chevron { flex: none; color: var(--ink-2); }
.ask-composer__check { flex: none; color: var(--brand); }
.ask-composer .land__pop.ask-composer__projects { top: calc(-1 * var(--sp-2)); bottom: auto; left: calc(100% + var(--sp-2) + var(--sp-3)); right: auto; width: 240px; max-height: min(280px, 50vh); padding: var(--sp-2); gap: var(--sp-1); overflow-y: auto; }
/* The Skills and project lists of the + menu are the same list as the one / opens (rows and look from AskComposerMenu). */
.ask-composer .land__pop.ask-composer__sublist { width: 320px; max-height: min(320px, 50vh); padding: 6px; gap: 2px; border-color: var(--hairline); border-radius: var(--r-input); }
.ask-composer__projects::before { content: ""; position: absolute; top: 0; bottom: 0; right: 100%; width: calc(var(--sp-2) + var(--sp-3) + 2px); }
.ask-composer__item { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-3); border: 0; border-radius: var(--r-input); background: transparent; color: var(--ink); font: var(--text-small); text-align: left; cursor: pointer; }
.ask-composer__item:hover { background: var(--surface-hover); }
.ask-composer__item:focus-visible { outline: none; box-shadow: var(--focus); }
.ask-composer__sep { height: 1px; margin: var(--sp-1) var(--sp-2); background: var(--hairline); }
.ask-composer__pop-end { left: auto; right: 0; }
.ask-composer__models { display: flex; flex-direction: column; gap: var(--sp-3); max-height: min(240px, 40vh); margin-right: calc(-1 * var(--sp-2)); padding-right: var(--sp-2); overflow-y: auto; overscroll-behavior: contain; }
.ask-composer__mode-pick, .ask-composer__send-icon { display: none; }
.ask-composer__hint { display: block; margin-top: 2px; color: var(--ink-2); white-space: normal; }
.ask-chips { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
.ask-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ask-chip--named { border: 1px solid var(--brand-border); font-weight: 700; }
.ask-chip__x { display: inline-grid; place-items: center; width: 18px; height: 18px; margin-left: 2px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: inherit; cursor: pointer; }
.ask-chip__x:hover { background: var(--surface-hover); }
.ask-chip__x:focus-visible { outline: none; box-shadow: var(--focus); }
@media (max-width: 767px) {
    .ask-composer.land__composer { padding: var(--sp-3) var(--sp-4); gap: var(--sp-3); }
    .ask-composer .land__controls { flex-wrap: nowrap; }
    .ask-composer .land__pop-wrap { position: static; }
    .ask-composer .land__pop { box-sizing: border-box; left: 0; right: 0; bottom: 100%; width: auto; max-height: 50vh; overflow-y: auto; }
    .ask-composer .land__pop.ask-composer__projects { position: static; width: auto; max-height: 40vh; margin-left: var(--sp-5); border: 0; box-shadow: none; padding: 0; }
    .ask-composer .land__pop.ask-composer__projects .ask-menu__item { font: var(--text-small); }
    .ask-composer__chevron { transform: rotate(90deg); }
    .ask-composer__modes { display: none; }
    .ask-composer__mode-pick { display: inline-flex; }
    .ask-composer__end { margin-left: auto; }
    .ask-composer .land__spacer { display: none; }
    .ask-composer .ask-composer__label { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
    .ask-composer__caret { display: none; }
    .ask-composer__send-icon { display: inline-block; }
    .ask-composer__model, .ask-composer__submit { justify-content: center; min-width: 32px; padding: 0 var(--sp-2); }
}
/* A finger needs a bigger target than a mouse pointer: phones and tablets. */
@media (pointer: coarse) {
    .ask-composer .land__ctl, .ask-composer .ah-btn--sm { min-height: 40px; }
    .ask-composer .ask-composer__icon, .ask-composer__model, .ask-composer__submit { min-width: 40px; }
    .ask-composer .ah-tab { height: 36px; }
    .ask-composer__item { min-height: 44px; }
    .ask-chip__x { width: 28px; height: 28px; }
}
</style>
