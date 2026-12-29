<template>
    <div class="prv" data-test="plugin-reviews">
        <CardSkeleton v-if="loading && !data" :rows="5" />

        <EmptyState
            v-else-if="failed && !data"
            data-test="prv-failed"
            :title="$t('Marketplace.reviews_failed')"
            :message="$t('Marketplace.load_failed_body')"
            :action-label="$t('Marketplace.retry')"
            @action="load(1)"
        />

        <template v-else-if="data">
            <div v-if="data.count" class="prv__summary" data-test="prv-summary">
                <div class="prv__score">
                    <span class="prv__average">{{ average }}</span>
                    <RatingStars :average="data.average" :size="16" />
                    <span class="prv__count">{{ $t('Marketplace.rating_count', { n: number(data.count) }, data.count) }}</span>
                </div>
                <ul class="prv__bars">
                    <li v-for="star in [5, 4, 3, 2, 1]" :key="star" class="prv__bar">
                        <span class="prv__bar-label">{{ $t('Marketplace.rating_one', { n: star }, star) }}</span>
                        <span class="prv__bar-track" aria-hidden="true"><span class="prv__bar-fill" :style="{ width: `${shareOf(star)}%` }"></span></span>
                        <span class="prv__bar-count">{{ number(data.distribution[star] || 0) }}</span>
                    </li>
                </ul>
            </div>
            <p v-else class="prv__none" data-test="prv-none">{{ $t('Marketplace.reviews_none') }}</p>

            <p v-if="data.storeFailed" class="prv__notice" data-test="prv-store-failed">{{ $t('Marketplace.reviews_store_failed') }}</p>

            <form v-if="data.canReview && (editing || !mine)" class="prv__form" data-test="prv-form" @submit.prevent="save">
                <RatingInput v-model="rating" :disabled="saving" />
                <label class="ah-field">
                    <span class="ah-field__label">{{ $t('Marketplace.review_text_label') }}</span>
                    <textarea v-model="text" class="ah-input ah-textarea" rows="3" :maxlength="MAX_REVIEW_TEXT" :disabled="saving" :placeholder="$t('Marketplace.review_text_placeholder')" data-test="prv-text"></textarea>
                </label>
                <p class="prv__hint">{{ data.shared ? $t('Marketplace.review_hint_shared') : $t('Marketplace.review_hint_private') }}</p>
                <div class="prv__buttons">
                    <button type="submit" class="ah-btn ah-btn--primary ah-btn--sm" :disabled="!rating || saving" data-test="prv-save">{{ mine ? $t('Marketplace.review_update') : $t('Marketplace.review_submit') }}</button>
                    <button v-if="mine" type="button" class="ah-btn ah-btn--outline ah-btn--sm" :disabled="saving" @click="editing = false">{{ $t('Marketplace.review_cancel') }}</button>
                </div>
            </form>
            <p v-else-if="!data.canReview" class="prv__hint" data-test="prv-install-first">{{ $t('Marketplace.review_install_first') }}</p>

            <section v-if="company.length" class="prv__group" data-test="prv-company">
                <h3 class="prv__title">{{ $t('Marketplace.reviews_company') }}</h3>
                <ul class="prv__list">
                    <PluginReviewItem v-for="review in company" :key="review.id" :review="review" :person="personOf(review.userId)" :developer="developer">
                        <template v-if="review.mine && !editing" #default>
                            <button type="button" class="ah-btn ah-btn--outline ah-btn--sm" data-test="prv-edit" @click="startEdit">{{ $t('Marketplace.review_edit') }}</button>
                            <button type="button" class="ah-btn ah-btn--outline ah-btn--sm" :disabled="saving" data-test="prv-delete" @click="remove">{{ $t('Marketplace.review_delete') }}</button>
                        </template>
                    </PluginReviewItem>
                </ul>
            </section>

            <section v-if="data.others.length || data.hasMore" class="prv__group" data-test="prv-others">
                <h3 class="prv__title">{{ $t('Marketplace.reviews_others') }}</h3>
                <ul class="prv__list">
                    <PluginReviewItem v-for="review in data.others" :key="review.id" :review="review" :developer="developer" />
                </ul>
                <button v-if="data.hasMore" type="button" class="ah-btn ah-btn--outline ah-btn--sm" :disabled="loading" data-test="prv-more" @click="load(data.page + 1)">{{ $t('Marketplace.reviews_more') }}</button>
            </section>
        </template>
    </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useToast } from 'vue-toast-notification';
import { apiRequest } from '@/services';
import { useGetterFunctions } from '@/composable';
import CardSkeleton from '@/components/atom/CardSkeleton/CardSkeleton.vue';
import EmptyState from '@/components/atom/EmptyState/EmptyState.vue';
import { languageTagOf } from '@/views/Settings/Language/localePrefs';
import RatingStars from './RatingStars.vue';
import RatingInput from './RatingInput.vue';
import PluginReviewItem from './PluginReviewItem.vue';
import { MAX_REVIEW_TEXT } from './rating';

const props = defineProps({
    pluginId: { type: String, required: true },
    developer: { type: String, default: '' },
    /* Installing or removing the app changes who may rate it. */
    installed: { type: Boolean, default: false },
});
const emit = defineEmits(['rated']);

const { t, locale } = useI18n();
const $toast = useToast();
const { getUser } = useGetterFunctions();

const data = ref(null);
const loading = ref(false);
const failed = ref(false);
const saving = ref(false);
const editing = ref(false);
const rating = ref(0);
const text = ref('');

const url = computed(() => `/api/v2/plugins/${encodeURIComponent(props.pluginId)}/reviews`);
const mine = computed(() => data.value?.company.find((review) => review.mine) || null);
const company = computed(() => (data.value?.company || []).filter((review) => !(review.mine && editing.value)));
const number = (value, options) => new Intl.NumberFormat(languageTagOf(locale.value), options).format(value);
const average = computed(() => number(data.value.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const shareOf = (star) => (data.value.count ? ((data.value.distribution[star] || 0) / data.value.count) * 100 : 0);

function personOf(userId) {
    const user = getUser(userId);
    return { name: user?.Employee_Name || t('Marketplace.review_someone'), image: user?.Employee_profileImageURL || '' };
}

/* A reply to one of our own reviews arrives with the store's page that holds it, which may be a later one. */
function withPage(before, next) {
    const known = new Map(before.company.map((review) => [review.id, review.reply]));
    return {
        ...next,
        company: next.company.map((review) => ({ ...review, reply: review.reply || known.get(review.id) || null })),
        others: [...before.others, ...next.others.filter((review) => !before.others.some((seen) => seen.id === review.id))],
    };
}

async function load(page) {
    const asked = props.pluginId;
    loading.value = true;
    failed.value = false;
    try {
        const res = await apiRequest('get', `${url.value}?page=${page}`);
        if (asked !== props.pluginId) return;
        const next = res.data.data;
        data.value = page > 1 && data.value ? withPage(data.value, next) : next;
    } catch {
        if (asked === props.pluginId) failed.value = true;
    }
    loading.value = false;
}

function startEdit() {
    rating.value = mine.value.rating;
    text.value = mine.value.text;
    editing.value = true;
}

async function change(request, done) {
    if (saving.value) return;
    saving.value = true;
    try {
        await request();
        editing.value = false;
        rating.value = 0;
        text.value = '';
        $toast.success(done, { position: 'top-right' });
        await load(1);
        emit('rated', { average: data.value.average, count: data.value.count });
    } catch (error) {
        $toast.error(error?.response?.data?.statusText || t('Marketplace.action_failed'), { position: 'top-right' });
    } finally {
        saving.value = false;
    }
}

const save = () => (rating.value ? change(() => apiRequest('put', url.value, { rating: rating.value, text: text.value.trim() }), t('Marketplace.review_saved')) : undefined);
const remove = () => change(() => apiRequest('delete', url.value), t('Marketplace.review_removed'));

watch(() => props.pluginId, () => {
    data.value = null;
    editing.value = false;
    load(1);
});
watch(() => props.installed, () => load(1));
onMounted(() => load(1));
</script>

<style scoped>
.prv { display: flex; flex-direction: column; gap: 20px; }
.prv__summary { display: flex; align-items: center; gap: 28px; flex-wrap: wrap; }
.prv__score { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.prv__average { font-size: 34px; font-weight: 600; line-height: 1; color: var(--ink); font-variant-numeric: tabular-nums; }
.prv__count { font-size: 12px; color: var(--ink-2); }
.prv__bars { flex: 1; min-width: 220px; max-width: 420px; margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
.prv__bar { display: grid; grid-template-columns: 58px 1fr 40px; align-items: center; gap: 10px; font-size: 12px; color: var(--ink-2); }
.prv__bar-track { height: 6px; border-radius: 3px; background: var(--fill); overflow: hidden; }
.prv__bar-fill { display: block; height: 100%; background: var(--warn); border-radius: 3px; }
.prv__bar-count { text-align: right; font-variant-numeric: tabular-nums; }
.prv__none { margin: 0; font-size: 14px; color: var(--ink-2); }
.prv__notice { margin: 0; padding: 10px 14px; font-size: 13px; color: var(--ink-2); border: 1px solid var(--border); border-radius: 8px; }
.prv__form { display: flex; flex-direction: column; align-items: stretch; gap: 12px; padding: 16px; border: 1px solid var(--border); border-radius: 10px; }
.prv__hint { margin: 0; font-size: 12.5px; color: var(--ink-2); }
.prv__buttons { display: flex; gap: 8px; }
.prv__title { margin: 0; font-size: 14px; font-weight: 600; color: var(--ink); }
.prv__list { margin: 0; padding: 0; list-style: none; }
</style>
