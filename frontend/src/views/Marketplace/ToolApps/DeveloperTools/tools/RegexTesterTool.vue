<template>
    <div class="dvt">
        <div class="dvt-row">
            <label class="dvt-field dvt-field--grow">
                {{ $t('DevTools.regex_pattern') }}
                <input v-model="pattern" type="text" class="ah-input dvt-mono" spellcheck="false" data-test="dev-regex-pattern" />
            </label>
        </div>
        <div class="dvt-row" role="group" :aria-label="$t('DevTools.regex_flags')">
            <label v-for="flag in FLAGS" :key="flag.char" class="dvt-check" :title="$t(flag.label)">
                <input v-model="flags" type="checkbox" class="ah-check" :value="flag.char" />
                <code>{{ flag.char }}</code> {{ $t(flag.label) }}
            </label>
        </div>
        <label class="dvt-field">
            {{ $t('DevTools.regex_text') }}
            <textarea v-model="text" class="ah-input dvt-area" rows="8" spellcheck="false" data-test="dev-regex-text"></textarea>
        </label>
        <label class="dvt-field">
            {{ $t('DevTools.regex_replace') }}
            <input v-model="replacement" type="text" class="ah-input dvt-mono" spellcheck="false" :placeholder="$t('DevTools.regex_replace_hint', { first: '$1', named: '$<name>' })" />
        </label>

        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <template v-else-if="result">
            <p class="dvt-lead" data-test="dev-regex-count">{{ $t('DevTools.regex_count', { n: result.count }, result.count) }}</p>
            <p v-if="result.truncated" class="dvt-note">{{ $t('DevTools.regex_truncated', { n: result.count }) }}</p>
            <pre class="dvt-preview" data-test="dev-regex-preview"><template v-for="(segment, i) in segments" :key="i"><mark v-if="segment.hit" class="dvt-hit">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template></pre>
            <table v-if="result.matches.length" class="dvt-table">
                <thead>
                    <tr>
                        <th>{{ $t('DevTools.regex_index') }}</th>
                        <th>{{ $t('DevTools.regex_match') }}</th>
                        <th>{{ $t('DevTools.regex_groups') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(match, i) in result.matches.slice(0, SHOWN)" :key="i" data-test="dev-regex-row">
                        <td>{{ match.index }}</td>
                        <td class="dvt-mono">{{ match.match }}</td>
                        <td class="dvt-mono">{{ groupsText(match) }}</td>
                    </tr>
                </tbody>
            </table>
            <OutputBox v-if="replacement" :value="result.replaced || ''" :label="$t('DevTools.regex_replaced')" :rows="6" />
        </template>
    </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import { errorText, LIMITS } from '../lib/shared';
import { runRegexIsolated } from '../lib/regexRunner';

const SHOWN = 200;
const FLAGS = [
    { char: 'g', label: 'DevTools.flag_g' },
    { char: 'i', label: 'DevTools.flag_i' },
    { char: 'm', label: 'DevTools.flag_m' },
    { char: 's', label: 'DevTools.flag_s' },
    { char: 'u', label: 'DevTools.flag_u' },
    { char: 'y', label: 'DevTools.flag_y' },
];

const { t } = useI18n();
const pattern = ref('(\\w+)@(\\w+)\\.com');
const flags = ref(['g']);
const text = ref('');
const replacement = ref('');
const result = ref(null);
const error = ref('');

let run = 0;
let debounce;

async function test() {
    const mine = ++run;
    if (!pattern.value) { result.value = null; error.value = ''; return; }
    if (text.value.length > LIMITS.text) {
        result.value = null;
        error.value = t('DevTools.err_too_long', { max: LIMITS.text });
        return;
    }
    try {
        const found = await runRegexIsolated({ pattern: pattern.value, flags: flags.value.join(''), text: text.value, replacement: replacement.value || undefined });
        if (mine !== run) return;
        result.value = found;
        error.value = '';
    } catch (e) {
        if (mine !== run) return;
        result.value = null;
        error.value = errorText(t, e);
    }
}

watch([pattern, flags, text, replacement], () => {
    clearTimeout(debounce);
    debounce = setTimeout(test, 200);
}, { immediate: true, deep: true });

const segments = computed(() => {
    const out = [];
    let at = 0;
    (result.value?.matches || []).forEach((match) => {
        if (match.end === match.index) return;
        if (match.index > at) out.push({ text: text.value.slice(at, match.index), hit: false });
        out.push({ text: text.value.slice(match.index, match.end), hit: true });
        at = match.end;
    });
    if (at < text.value.length) out.push({ text: text.value.slice(at), hit: false });
    return out;
});

function groupsText(match) {
    if (match.named) return Object.entries(match.named).map(([name, value]) => `${name}=${value ?? '∅'}`).join('  ');
    return match.groups.map((group, i) => `$${i + 1}=${group ?? '∅'}`).join('  ');
}
</script>

<style scoped src="./devTool.css"></style>
