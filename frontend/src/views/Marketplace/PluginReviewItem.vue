<template>
    <li class="rvi" data-test="review">
        <div class="rvi__head">
            <UserProfile v-if="person" decorative :show-dot="false" :is-border="false" width="28px" thumbnail="30x30" :data="{ image: person.image, title: person.name }" />
            <div class="rvi__who">
                <span class="rvi__name">{{ person ? person.name : $t('Marketplace.review_someone') }}</span>
                <span class="rvi__meta">{{ meta }}</span>
            </div>
            <RatingStars :average="review.rating" />
        </div>
        <p v-if="review.text" class="rvi__text" data-test="review-text">{{ review.text }}</p>
        <div v-if="review.reply" class="rvi__reply" data-test="review-reply">
            <span class="rvi__reply-by">{{ $t('Marketplace.review_reply_from', { name: developer }) }}</span>
            <p class="rvi__text">{{ review.reply.text }}</p>
        </div>
        <div v-if="$slots.default" class="rvi__actions"><slot /></div>
    </li>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import UserProfile from '@/components/atom/UserProfile/UserProfile.vue';
import { languageTagOf } from '@/views/Settings/Language/localePrefs';
import RatingStars from './RatingStars.vue';

const props = defineProps({
    review: { type: Object, required: true },
    /* { name, image } for a review from this company; without it the reviewer is never named. */
    person: { type: Object, default: null },
    developer: { type: String, default: '' },
});

const { locale } = useI18n();
const meta = computed(() => {
    const time = Date.parse(props.review.updatedAt || props.review.createdAt || '');
    const date = Number.isNaN(time) ? '' : new Intl.DateTimeFormat(languageTagOf(locale.value), { dateStyle: 'medium' }).format(time);
    return [date, props.review.version && `v${props.review.version}`].filter(Boolean).join(' · ');
});
</script>

<style scoped>
.rvi { padding: 14px 0; border-bottom: 1px solid var(--border); }
.rvi:last-child { border-bottom: 0; }
.rvi__head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.rvi__who { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.rvi__name { font-size: 13px; font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
.rvi__meta { font-size: 12px; color: var(--ink-2); }
.rvi__text { margin: 8px 0 0; font-size: 13.5px; line-height: 1.55; color: var(--ink); white-space: pre-line; overflow-wrap: anywhere; }
.rvi__reply { margin: 10px 0 0; padding: 10px 12px; border-left: 3px solid var(--border); background: var(--fill); border-radius: 0 8px 8px 0; }
.rvi__reply .rvi__text { margin-top: 4px; }
.rvi__reply-by { font-size: 12px; font-weight: 600; color: var(--ink-2); }
.rvi__actions { display: flex; gap: 8px; margin-top: 10px; }
</style>
