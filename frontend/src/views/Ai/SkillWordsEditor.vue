<template>
    <Teleport to="body">
        <div class="aw-backdrop" @click.self="$emit('close')">
            <form class="ah-card aw sk-words" role="dialog" aria-modal="true" aria-labelledby="skw-title" novalidate @submit.prevent="save" @keydown.esc="$emit('close')">
                <div class="aw__head">
                    <h2 id="skw-title" class="ah-h3 sk-words__title">{{ heading }}</h2>
                    <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="$t('Ai.cancel')" @click="$emit('close')">
                        <ShellIcon name="x" :size="15" />
                    </button>
                </div>

                <div class="aw__body">
                    <p class="ai-lead">{{ $t('SkillWords.lead') }}</p>

                    <div v-for="part in WORDS_PARTS" :key="part" class="ah-field">
                        <label class="ah-field__label" :for="`skw-${part}`">{{ $t(`SkillWords.label_${part}`) }}</label>
                        <span :id="`skw-${part}-hint`" class="ah-field__hint">{{ $t(`SkillWords.hint_${part}`) }}</span>
                        <input
                            v-if="part === 'name'"
                            :id="`skw-${part}`"
                            v-model="form.name"
                            type="text"
                            class="ah-input"
                            :class="{ 'ah-input--error': problems[part] }"
                            :aria-invalid="problems[part] ? 'true' : 'false'"
                            :aria-describedby="describedBy(part)"
                            :placeholder="$t('SkillWords.placeholder_name')"
                            @input="clear(part)"
                        />
                        <textarea
                            v-else
                            :id="`skw-${part}`"
                            v-model="form[part]"
                            class="ah-input ah-textarea"
                            :class="[{ 'ah-input--error': problems[part] }, `sk-words__${part}`]"
                            :aria-invalid="problems[part] ? 'true' : 'false'"
                            :aria-describedby="describedBy(part)"
                            @input="clear(part)"
                        ></textarea>
                        <span v-if="problems[part]" :id="`skw-${part}-why`" class="ah-field__error" :data-test="`skw-why-${part}`">{{ problemText(t, part, problems[part]) }}</span>
                        <span :id="`skw-${part}-count`" class="ah-field__hint sk-words__count" :class="{ 'sk-words__count--over': left(part) < 0 }">{{ leftText(part) }}</span>
                    </div>

                    <p v-if="waitNote" class="ah-small sk-words__wait" data-test="skw-waits">{{ waitNote }}</p>
                    <p v-if="formError" class="ah-field__error" role="alert" data-test="skw-error">{{ formError }}</p>
                </div>

                <div class="aw__foot">
                    <div class="ah-toolbar__spacer"></div>
                    <button type="button" class="ah-btn ah-btn--secondary" @click="$emit('close')">{{ $t('Ai.cancel') }}</button>
                    <button type="submit" class="ah-btn ah-btn--primary" :disabled="busy" data-test="skw-save">{{ busy ? $t('Ai.saving') : $t('Ai.save') }}</button>
                </div>
            </form>
        </div>
    </Teleport>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import { useAgents } from "./useAgents";
import { useAgentAccess } from "./agentAccess";
import { WORDS_LIMITS, WORDS_PARTS, problemText, refusalsByPart, sameWords, tidyWords, waitsForApproval, wordsOf, wordsProblems } from "./skillWords";

defineOptions({ name: "SkillWordsEditor" });

const props = defineProps({
    skill: { type: Object, default: null },
});
const emit = defineEmits(["close", "saved"]);

const { t } = useI18n();
const { createSkill, updateSkill } = useAgents();
const { canManage } = useAgentAccess();

const isChange = computed(() => Boolean(props.skill && props.skill.key));
const heading = computed(() => (isChange.value ? t("SkillWords.change_title", { name: props.skill.name || props.skill.key }) : t("SkillWords.new_title")));
const before = tidyWords(wordsOf(props.skill));
const form = reactive({ ...wordsOf(props.skill) });
const problems = reactive({});
const formError = ref("");
const busy = ref(false);

const waitNote = computed(() => {
    if (canManage.value) return "";
    if (!isChange.value) return t("SkillWords.waits_new");
    const state = props.skill.approval && props.skill.approval.state;
    return state === "pending" || state === "declined" ? t("SkillWords.waits_again") : t("SkillWords.waits_change");
});

const left = (part) => WORDS_LIMITS[part] - tidyWords(form)[part].length;
const leftText = (part) => {
    const n = left(part);
    return n < 0 ? t("SkillWords.over", { n: (-n).toLocaleString() }, -n) : t("SkillWords.left", { n: n.toLocaleString() }, n);
};
const describedBy = (part) => [`skw-${part}-hint`, problems[part] ? `skw-${part}-why` : "", `skw-${part}-count`].filter(Boolean).join(" ");

const clear = (part) => {
    delete problems[part];
    formError.value = "";
};
const showProblems = async (found) => {
    WORDS_PARTS.forEach((part) => { delete problems[part]; });
    Object.entries(found).forEach(([part, problem]) => { if (part !== "other") problems[part] = problem; });
    const first = WORDS_PARTS.find((part) => problems[part]);
    formError.value = first ? t("SkillWords.fix") : problemText(t, "other", found.other);
    await nextTick();
    if (first) document.getElementById(`skw-${first}`)?.focus();
};

const save = async () => {
    const words = tidyWords(form);
    const found = wordsProblems(words);
    if (Object.keys(found).length) return showProblems(found);
    if (isChange.value && sameWords(words, before)) {
        formError.value = t("SkillWords.nothing_changed");
        return undefined;
    }
    busy.value = true;
    formError.value = "";
    try {
        const saved = isChange.value ? await updateSkill(props.skill.key, words) : await createSkill({ form: "words", ...words });
        emit("saved", { skill: saved, waits: waitsForApproval(saved) });
    } catch (error) {
        const refused = refusalsByPart(error && error.errors);
        if (Object.keys(refused).length) await showProblems(refused);
        else formError.value = (error && error.message) || t("Ai.skill_save_failed");
    } finally {
        busy.value = false;
    }
    return undefined;
};

onMounted(() => document.getElementById("skw-name")?.focus());
</script>

<style>
.sk-words { width: 600px; }
.sk-words__title { margin: 0; }
.sk-words .sk-words__instructions { min-height: 168px; }
.sk-words__count { align-self: flex-end; }
.sk-words__count--over { color: var(--danger-ink); }
.sk-words__wait { margin: 0; padding: 10px 12px; border-radius: var(--r-input); background: var(--surface-2); color: var(--ink-2); }
</style>
