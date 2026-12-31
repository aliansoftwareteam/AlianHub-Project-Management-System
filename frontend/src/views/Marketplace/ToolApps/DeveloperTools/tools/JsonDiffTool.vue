<template>
    <div class="dvt">
        <div class="dvt-cols">
            <label class="dvt-field">
                {{ $t('DevTools.diff_left') }}
                <textarea v-model="left" class="ah-input dvt-area" rows="12" spellcheck="false" data-test="dev-diff-left"></textarea>
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.diff_right') }}
                <textarea v-model="right" class="ah-input dvt-area" rows="12" spellcheck="false" data-test="dev-diff-right"></textarea>
            </label>
        </div>
        <div class="dvt-row">
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-diff-run" @click="compare">{{ $t('DevTools.compare') }}</button>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <template v-else-if="result">
            <p v-if="!result.changes.length" class="dvt-ok" data-test="dev-diff-same">{{ $t('DevTools.diff_same') }}</p>
            <template v-else>
                <p class="dvt-lead" data-test="dev-diff-count">{{ $t('DevTools.diff_count', { n: result.changes.length }, result.changes.length) }}</p>
                <p v-if="result.truncated" class="dvt-note">{{ $t('DevTools.diff_truncated', { n: result.changes.length }) }}</p>
                <table class="dvt-table">
                    <thead>
                        <tr>
                            <th>{{ $t('DevTools.diff_path') }}</th>
                            <th>{{ $t('DevTools.diff_change') }}</th>
                            <th>{{ $t('DevTools.diff_before') }}</th>
                            <th>{{ $t('DevTools.diff_after') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="(change, i) in result.changes" :key="i" data-test="dev-diff-row">
                            <td class="dvt-mono">{{ change.path }}</td>
                            <td><span class="dvt-tag" :class="`dvt-tag--${change.type}`">{{ $t(`DevTools.diff_${change.type}`) }}</span></td>
                            <td class="dvt-mono">{{ previewValue(change.before) }}</td>
                            <td class="dvt-mono">{{ previewValue(change.after) }}</td>
                        </tr>
                    </tbody>
                </table>
            </template>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { parseJson, diffJson } from '../lib/shared';
import { previewValue } from '../lib/options';

const { t } = useI18n();
const left = ref('');
const right = ref('');
const result = ref(null);
const error = ref('');

function parseSide(text, side) {
    const parsed = parseJson(text);
    if (parsed.ok) return parsed.value;
    const { line, column, message } = parsed.error;
    throw new Error(t('DevTools.diff_side_invalid', { side: t(`DevTools.diff_${side}`), line: line || '?', column: column || '?', message }));
}

function compare() {
    try {
        result.value = diffJson(parseSide(left.value, 'left'), parseSide(right.value, 'right'));
        error.value = '';
    } catch (e) {
        result.value = null;
        error.value = e.message;
    }
}
</script>

<style scoped src="./devTool.css"></style>
