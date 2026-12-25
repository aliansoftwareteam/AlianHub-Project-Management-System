<template>
    <Teleport to="body">
        <div class="aw-backdrop" @click.self="$emit('close')">
            <div class="ah-card aw sk-kind" role="dialog" aria-modal="true" aria-labelledby="sk-kind-title" @keydown.esc="$emit('close')">
                <div class="aw__head">
                    <h2 id="sk-kind-title" class="ah-h3 sk-kind__title">{{ $t('SkillWords.kind_title') }}</h2>
                    <button type="button" class="ah-btn ah-btn--ghost ah-btn--sm" :aria-label="$t('Ai.cancel')" @click="$emit('close')">
                        <ShellIcon name="x" :size="15" />
                    </button>
                </div>
                <div class="aw__body">
                    <p class="ai-lead">{{ $t('SkillWords.kind_lead') }}</p>
                    <button ref="first" type="button" class="sk-kind__option" data-test="kind-words" @click="$emit('choose', 'words')">
                        <strong class="sk-kind__name">{{ $t('SkillWords.kind_words') }}</strong>
                        <span class="ah-small">{{ $t('SkillWords.kind_words_about') }}</span>
                    </button>
                    <button type="button" class="sk-kind__option" data-test="kind-full" @click="$emit('choose', 'full')">
                        <strong class="sk-kind__name">{{ $t('SkillWords.kind_full') }}</strong>
                        <span class="ah-small">{{ $t('SkillWords.kind_full_about') }}</span>
                    </button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup>
import { onMounted, ref } from "vue";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";

defineOptions({ name: "SkillKindChooser" });
defineEmits(["close", "choose"]);

const first = ref(null);
onMounted(() => first.value?.focus());
</script>

<style>
.sk-kind { width: 480px; }
.sk-kind__title { margin: 0; }
.sk-kind__option {
    display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; padding: 12px 14px;
    border: 1.5px solid var(--border); border-radius: var(--r-input); background: var(--surface); color: var(--ink);
    font: inherit; text-align: left; cursor: pointer;
}
.sk-kind__option:hover { border-color: var(--brand); }
.sk-kind__option:focus-visible { outline: none; border-color: var(--brand); box-shadow: var(--focus); }
.sk-kind__name { font: var(--text-body); font-weight: 600; }
</style>
