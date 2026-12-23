<template>
    <Teleport to="body">
        <div class="ssw__scrim" @click.self="$emit('close')">
            <div ref="dialog" class="ssw" role="alertdialog" aria-modal="true" tabindex="-1" aria-labelledby="ssw-title" aria-describedby="ssw-text">
                <h3 id="ssw-title" class="ah-h3 ssw__title">{{ $t('Scrum.start_over_title', { sprint: sprint.name || '' }) }}</h3>
                <div id="ssw-text" class="ssw__text">
                    <p v-for="person in named" :key="person.userId" data-test="start-over-person">
                        {{ $t('Scrum.start_over_person', { name: person.name || $t('Scrum.capacity_unknown_person'), hours: formatMinutes(person.overMinutes) }) }}
                    </p>
                    <p v-if="unnamed">{{ $t('Scrum.start_over_more', { count: unnamed }, unnamed) }}</p>
                </div>
                <div class="ssw__actions">
                    <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-action="cancel" @click="$emit('close')">{{ $t('Projects.cancel') }}</button>
                    <button type="button" class="ah-btn ah-btn--outline ah-btn--sm" data-action="start-anyway" @click="$emit('start')">{{ $t('Scrum.start_anyway') }}</button>
                    <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-action="review" @click="$emit('review')">{{ $t('Scrum.review_capacity') }}</button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup>
import { computed, defineEmits, defineProps, ref } from 'vue';
import { formatMinutes } from '@/composable/useResourceWorkload';
import { useFocusTrap } from '@/composable/useFocusTrap';
import { useDialogEscape } from '@/composable/useDialogEscape';

defineOptions({ name: 'StartSprintWarning' });

const NAMED = 5;

const props = defineProps({
    sprint: { type: Object, required: true },
    capacity: { type: Object, required: true },
});
const emit = defineEmits(['close', 'start', 'review']);

const dialog = ref(null);
const over = computed(() => props.capacity.people.filter((person) => person.overMinutes > 0).sort((a, b) => b.overMinutes - a.overMinutes));
const named = computed(() => over.value.slice(0, NAMED));
const unnamed = computed(() => over.value.length - named.value.length);

useFocusTrap(dialog, ref(true));
useDialogEscape(ref(true), () => emit('close'));
</script>

<style scoped>
.ssw__scrim { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: var(--sp-7); background: var(--scrim); font-family: var(--font-ui); }
.ssw { width: min(440px, 100%); max-height: 90vh; overflow-y: auto; padding: var(--sp-9); border-radius: var(--r-modal); background: var(--surface); color: var(--ink); box-shadow: var(--shadow-modal); }
.ssw:focus { outline: none; }
.ssw__title { margin: 0 0 var(--sp-5); overflow-wrap: anywhere; }
.ssw__text { font: var(--text-body); color: var(--ink-2); overflow-wrap: anywhere; }
.ssw__text p { margin: 0 0 var(--sp-3); }
.ssw__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--sp-4); margin-top: var(--sp-8); }
</style>
