<template>
    <Teleport to="body">
        <div
            v-if="tip"
            class="ask-skill-tip"
            role="tooltip"
            :style="{ top: `${tip.top}px`, left: tip.left === undefined ? 'auto' : `${tip.left}px`, right: tip.right === undefined ? 'auto' : `${tip.right}px` }"
            data-test="ask-skill-tip"
        >{{ tip.text }}</div>
    </Teleport>
</template>

<script setup>
defineOptions({ name: "AskSkillTip" });

defineProps({
    tip: { type: Object, default: null }
});
</script>

<style>
.ask-skill-tip { position: fixed; z-index: 1000; width: max-content; max-width: 240px; padding: 8px 12px; border: 1px solid var(--hairline); border-radius: var(--r-input); background: var(--surface); box-shadow: var(--shadow-pop); color: var(--ink); font: var(--text-small); line-height: 1.4; pointer-events: none; }
@media (max-width: 767px) {
    .ask-skill-tip { display: none; }
}
</style>
