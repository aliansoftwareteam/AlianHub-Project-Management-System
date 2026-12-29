<template>
    <div class="pss" data-test="plugin-screenshots" tabindex="0" :aria-label="$t('Marketplace.screenshots')" @keydown.left.prevent="go(-1)" @keydown.right.prevent="go(1)">
        <figure class="pss__stage">
            <img
                class="pss__image"
                :src="current.url"
                :alt="current.caption || $t('Marketplace.screenshot_alt', { name, n: index + 1 })"
                referrerpolicy="no-referrer"
                data-test="pss-image"
            />
            <template v-if="shots.length > 1">
                <button type="button" class="pss__nav pss__nav--prev" :title="$t('Marketplace.screenshot_prev')" :aria-label="$t('Marketplace.screenshot_prev')" data-test="pss-prev" @click="go(-1)">
                    <ShellIcon name="chevronLeft" :size="18" />
                </button>
                <button type="button" class="pss__nav pss__nav--next" :title="$t('Marketplace.screenshot_next')" :aria-label="$t('Marketplace.screenshot_next')" data-test="pss-next" @click="go(1)">
                    <ShellIcon name="chevronRight" :size="18" />
                </button>
            </template>
            <figcaption class="pss__caption">
                <span v-if="current.caption" data-test="pss-caption">{{ current.caption }}</span>
                <span v-if="shots.length > 1" class="pss__position">{{ index + 1 }} / {{ shots.length }}</span>
            </figcaption>
        </figure>
        <div v-if="shots.length > 1" class="pss__thumbs">
            <button
                v-for="(shot, i) in shots"
                :key="shot.url + i"
                type="button"
                class="pss__thumb"
                :class="{ active: i === index }"
                :aria-label="$t('Marketplace.screenshot_show', { n: i + 1 })"
                :aria-current="i === index ? 'true' : undefined"
                data-test="pss-thumb"
                @click="index = i"
            >
                <img :src="shot.url" alt="" loading="lazy" referrerpolicy="no-referrer" />
            </button>
        </div>
    </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import ShellIcon from '@/components/organisms/Shell/ShellIcon.vue';

const props = defineProps({
    shots: { type: Array, required: true },
    name: { type: String, default: '' },
});

const index = ref(0);
const current = computed(() => props.shots[index.value] || props.shots[0]);

const go = (step) => {
    const total = props.shots.length;
    if (total > 1) index.value = (index.value + step + total) % total;
};

watch(() => props.shots, () => { index.value = 0; });
</script>

<style scoped>
.pss { margin-bottom: 24px; outline: none; }
.pss:focus-visible .pss__stage { box-shadow: var(--focus); }
.pss__stage { position: relative; margin: 0; border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--surface-hover); }
.pss__image { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: contain; object-position: top center; background: var(--surface-hover); }
.pss__nav { position: absolute; top: 45%; display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; border: 1px solid var(--border); border-radius: 50%; background: var(--surface); color: var(--ink); cursor: pointer; box-shadow: 0 1px 4px var(--shadow-ink); }
.pss__nav:hover { background: var(--surface-hover); }
.pss__nav:focus-visible { outline: none; box-shadow: var(--focus); }
.pss__nav--prev { left: 10px; }
.pss__nav--next { right: 10px; }
.pss__caption { display: flex; align-items: center; gap: 12px; padding: 8px 12px; font-size: 12.5px; color: var(--ink-2); background: var(--surface); border-top: 1px solid var(--border); }
.pss__caption:empty { display: none; }
.pss__position { margin-left: auto; font-variant-numeric: tabular-nums; }
.pss__thumbs { display: flex; gap: 8px; margin-top: 10px; overflow-x: auto; }
.pss__thumb { flex: 0 0 auto; width: 96px; padding: 0; border: 2px solid transparent; border-radius: 6px; overflow: hidden; background: none; cursor: pointer; opacity: .7; }
.pss__thumb img { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: cover; object-position: top left; }
.pss__thumb:hover { opacity: 1; }
.pss__thumb.active { border-color: var(--brand); opacity: 1; }
.pss__thumb:focus-visible { outline: none; box-shadow: var(--focus); }
</style>
