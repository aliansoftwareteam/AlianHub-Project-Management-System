<template>
    <ol class="ask-thread" :aria-label="$t('Ask.conversation_label')">
        <li v-for="turn in turns" :key="turn.key" class="ask-thread__turn" data-test="ask-turn">
            <p class="ask-thread__q"><span class="ah-sr-only">{{ $t('Ask.you_asked') }}</span><template v-for="(part, at) in namedParts(turn.question, [...(turn.mentions || []), ...appNames])" :key="at"><mark v-if="part.named" class="ask-thread__named">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></p>
            <p v-if="turn.mentions && turn.mentions.length" class="ask-thread__about" data-test="ask-turn-mentions">
                <span class="ah-sr-only">{{ $t('Ask.asked_about') }}</span>
                <span v-for="chip in turn.mentions" :key="`${chip.kind}-${chip.id}`" class="ah-chip ah-chip--brand ah-chip--sm ask-chip ask-chip--named"><ShellIcon :name="mentionIcon(chip.kind)" :size="11" />{{ chip.title }}</span>
            </p>
            <AskAnswer v-if="showsAnswer(turn)" :answer="turn" :streaming="turn.status === 'streaming'" :projects="projects" :project-id="projectId" />
            <AskPlanCard v-if="turn.mode === 'plan'" :turn="turn" @decide="$emit('decide', turn, $event)" />
            <p v-if="turn.status === 'stopped'" class="ah-small" data-test="ask-stopped">{{ $t('Ask.stopped') }}</p>
            <p v-else-if="turn.status === 'error'" class="ah-field__error" data-test="ask-turn-error">{{ turn.error }}</p>
            <p v-else-if="turn.status === 'empty' || turn.status === 'unconfigured'" class="ah-empty">{{ turn.error }}</p>
            <AskConnectorNotes v-if="turn.connectors" :connectors="turn.connectors" :thread-id="threadId" :chosen="turn.chosen || ''" :busy="streaming" @retry="$emit('retry', turn)" @choose="$emit('choose', turn, $event)" />
        </li>
    </ol>
</template>

<script setup>
import { computed } from "vue";
import ShellIcon from "@/components/organisms/Shell/ShellIcon.vue";
import AskAnswer from "./AskAnswer.vue";
import AskPlanCard from "./AskPlanCard.vue";
import AskConnectorNotes from "./AskConnectorNotes.vue";
import { mentionIcon } from "./askMentionLook";
import { namedParts } from "./askHighlight";

defineOptions({ name: "AskThread" });

const props = defineProps({
    turns: { type: Array, required: true },
    projects: { type: Array, default: () => [] },
    projectId: { type: String, default: "" },
    threadId: { type: String, default: "" },
    streaming: { type: Boolean, default: false },
    apps: { type: Array, default: () => [] }
});
defineEmits(["decide", "retry", "choose"]);

// A connected app the question names stands out even when it was sent with no chip, or reopened from history.
const appNames = computed(() => props.apps.filter((app) => app && app.connected && app.name).map((app) => ({ title: app.name })));

const showsAnswer = (turn) => turn.status === "streaming" || ((turn.status === "done" || turn.status === "stopped") && Boolean(turn.answer));
</script>

<style>
.ask-thread { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--sp-7); }
.ask-thread__turn { display: flex; flex-direction: column; gap: var(--sp-3); }
.ask-thread__about { align-self: flex-end; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--sp-2); max-width: 85%; margin: 0; }
.ask-thread__q { align-self: flex-end; max-width: 85%; margin: 0; padding: var(--sp-3) var(--sp-5); border-radius: var(--r-card); background: var(--brand-tint); color: var(--ink); white-space: pre-wrap; overflow-wrap: anywhere; }
.ask-thread__named { margin: 0 var(--sp-1); padding: 1px var(--sp-2); border-radius: var(--r-chip); background: var(--surface); color: var(--brand); font-weight: 700; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
@media (max-width: 480px) {
    .ask-thread__q { max-width: 100%; }
}
</style>
