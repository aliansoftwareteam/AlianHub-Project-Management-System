<template>
    <div class="tt-body ttd">
        <div class="tt-grid-2">
            <TextInput v-model="left" :label="$t('TextTools.diff_original')" test-id="diff-left" />
            <TextInput v-model="right" :label="$t('TextTools.diff_changed')" test-id="diff-right" />
        </div>
        <div class="tt-row">
            <button type="button" class="ah-btn ah-btn--primary" data-test="diff-run" :disabled="!left && !right" @click="run">{{ $t('TextTools.diff_compare') }}</button>
            <label class="tt-check"><input v-model="ignoreCase" type="checkbox" class="ah-check" />{{ $t('TextTools.opt_ignore_case') }}</label>
            <label class="tt-check"><input v-model="ignoreWhitespace" type="checkbox" class="ah-check" />{{ $t('TextTools.opt_ignore_space') }}</label>
            <div v-if="result && result.rows" class="ah-tabs ttd-views" role="tablist">
                <button type="button" role="tab" class="ah-tab" :class="{ 'is-active': view === 'side' }" :aria-selected="view === 'side'" @click="view = 'side'">{{ $t('TextTools.diff_side') }}</button>
                <button type="button" role="tab" class="ah-tab" :class="{ 'is-active': view === 'inline' }" :aria-selected="view === 'inline'" data-test="diff-inline" @click="view = 'inline'">{{ $t('TextTools.diff_inline') }}</button>
            </div>
        </div>

        <p v-if="result?.tooLarge" class="tt-error" role="alert">{{ $t('TextTools.diff_too_large', { max: MAX_DIFF_CHARS.toLocaleString() }) }}</p>
        <p v-else-if="result?.tooDifferent" class="tt-error" role="alert">{{ $t('TextTools.diff_too_different') }}</p>
        <template v-else-if="result">
            <div class="tt-row">
                <p class="tt-note" data-test="diff-summary">
                    {{ identical ? $t('TextTools.diff_identical') : $t('TextTools.diff_summary', { added: result.added, removed: result.removed, unchanged: result.unchanged }) }}
                </p>
                <button v-if="!identical" type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="diff-download" @click="download">{{ $t('ToolApps.download') }}</button>
            </div>

            <div v-if="view === 'side'" class="ttd-table ttd-table--side" data-test="diff-side">
                <div v-for="(pair, i) in visiblePairs" :key="i" class="ttd-pair">
                    <template v-for="side in ['left', 'right']" :key="side">
                        <span class="ttd-no">{{ pair[side]?.no ?? '' }}</span>
                        <span class="ttd-cell" :class="pair[side] ? `ttd-${pair[side].type}` : 'ttd-empty'">
                            <template v-if="pair.segments && pair[side]">
                                <span v-for="(seg, k) in pair.segments[side]" :key="k" :class="{ 'ttd-mark': seg.changed }">{{ seg.text }}</span>
                            </template>
                            <template v-else>{{ pair[side]?.text ?? '' }}</template>
                        </span>
                    </template>
                </div>
            </div>
            <div v-else class="ttd-table ttd-table--inline" data-test="diff-inline-view">
                <div v-for="(row, i) in visibleRows" :key="i" class="ttd-line" :class="`ttd-${row.type}`">
                    <span class="ttd-no">{{ row.oldNo ?? '' }}</span>
                    <span class="ttd-no">{{ row.newNo ?? '' }}</span>
                    <span class="ttd-sign" aria-hidden="true">{{ SIGN[row.type] }}</span>
                    <span class="ttd-text">{{ row.text }}</span>
                </div>
            </div>
            <p v-if="clipped" class="tt-note">{{ $t('TextTools.diff_clipped', { shown: SHOWN.toLocaleString() }) }}</p>
        </template>
    </div>
</template>

<script setup>
import { ref, computed, shallowRef } from 'vue';
import TextInput from '../TextInput.vue';
import { compareText, unifiedText, MAX_DIFF_CHARS } from '../lib/diff';

const SHOWN = 3000;
const SIGN = { same: ' ', del: '−', add: '+' };
const emit = defineEmits(['done']);

const left = ref('');
const right = ref('');
const ignoreCase = ref(false);
const ignoreWhitespace = ref(false);
const view = ref('side');
const result = shallowRef(null);

const identical = computed(() => result.value && !result.value.added && !result.value.removed);
const visiblePairs = computed(() => (result.value?.pairs || []).slice(0, SHOWN));
const visibleRows = computed(() => (result.value?.rows || []).slice(0, SHOWN));
const clipped = computed(() => (view.value === 'side' ? result.value?.pairs?.length : result.value?.rows?.length) > SHOWN);

function run() {
    result.value = compareText(left.value, right.value, { ignoreCase: ignoreCase.value, ignoreWhitespace: ignoreWhitespace.value });
}

function download() {
    emit('done', { data: unifiedText(result.value.rows), filename: 'changes.diff', type: 'text/plain' });
}
</script>

<style scoped>
.ttd-views { margin-left: auto; }
.ttd-table { border: 1px solid var(--border); border-radius: 8px; overflow: auto; max-height: 60vh; font-family: var(--font-mono); font-size: 12px; line-height: 1.55; background: var(--surface); }
.ttd-pair { display: grid; grid-template-columns: 44px 1fr 44px 1fr; }
.ttd-line { display: grid; grid-template-columns: 44px 44px 18px 1fr; }
.ttd-no { padding: 0 8px; text-align: right; color: var(--ink-2); background: var(--surface-2); user-select: none; border-right: 1px solid var(--hairline); }
.ttd-cell, .ttd-text { padding: 0 8px; white-space: pre-wrap; word-break: break-word; color: var(--ink); min-height: 1.55em; }
.ttd-sign { text-align: center; color: var(--ink-2); user-select: none; }
.ttd-del { background: var(--danger-bg); }
.ttd-add { background: var(--ok-bg); }
.ttd-empty { background: var(--fill); }
.ttd-del .ttd-mark { background: var(--danger); color: var(--on-danger); border-radius: 2px; }
.ttd-add .ttd-mark { background: var(--ok); color: var(--on-brand); border-radius: 2px; }
.ttd-line.ttd-del .ttd-sign { color: var(--danger-ink); }
.ttd-line.ttd-add .ttd-sign { color: var(--ok-ink); }
@media (max-width: 720px) {
    .ttd-pair { grid-template-columns: 32px 1fr 32px 1fr; }
}
</style>
