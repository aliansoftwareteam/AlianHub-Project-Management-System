<template>
    <div class="dvt">
        <label class="dvt-field">
            {{ $t('ToolApps.input') }}
            <textarea v-model="input" class="ah-input dvt-area" rows="6" spellcheck="false" data-test="dev-url-input"></textarea>
        </label>
        <div class="dvt-row">
            <label class="dvt-check"><input v-model="whole" type="checkbox" class="ah-check" />{{ $t('DevTools.url_whole') }}</label>
            <label class="dvt-check"><input v-model="plusAsSpace" type="checkbox" class="ah-check" />{{ $t('DevTools.url_plus') }}</label>
        </div>
        <div class="dvt-row">
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-url-encode" @click="encode">{{ $t('DevTools.encode') }}</button>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="dev-url-decode" @click="decode">{{ $t('DevTools.decode') }}</button>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="dev-url-parse" @click="parse">{{ $t('DevTools.url_parse') }}</button>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <OutputBox v-if="!parsed" :value="output" :label="$t('ToolApps.output')" :rows="6" />
        <template v-else>
            <h3 class="dvt-section-title">{{ $t('DevTools.url_parts') }}</h3>
            <table class="dvt-table" data-test="dev-url-parts">
                <tbody>
                    <tr v-for="part in parsed.parts" :key="part.name">
                        <th>{{ $t(`DevTools.url_${part.name}`) }}</th>
                        <td class="dvt-mono">{{ part.value }}</td>
                    </tr>
                </tbody>
            </table>
            <h3 class="dvt-section-title">{{ $t('DevTools.url_query') }}</h3>
            <p v-if="!parsed.params.length" class="dvt-note">{{ $t('DevTools.url_no_query') }}</p>
            <table v-else class="dvt-table" data-test="dev-url-params">
                <thead>
                    <tr>
                        <th>{{ $t('DevTools.name') }}</th>
                        <th>{{ $t('DevTools.value') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(param, i) in parsed.params" :key="i">
                        <td class="dvt-mono">{{ param.name }}</td>
                        <td class="dvt-mono">{{ param.value }}</td>
                    </tr>
                </tbody>
            </table>
        </template>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import { encodeUrl, decodeUrl, parseUrl } from '../lib/url';
import { errorText } from '../lib/shared';

const { t } = useI18n();
const input = ref('');
const whole = ref(false);
const plusAsSpace = ref(false);
const output = ref('');
const parsed = ref(null);
const error = ref('');

function attempt(fn) {
    parsed.value = null;
    try {
        fn();
        error.value = '';
    } catch (e) {
        output.value = '';
        error.value = errorText(t, e);
    }
}

const encode = () => attempt(() => { output.value = encodeUrl(input.value, { whole: whole.value }); });
const decode = () => attempt(() => { output.value = decodeUrl(input.value, { plusAsSpace: plusAsSpace.value }); });
const parse = () => attempt(() => { parsed.value = parseUrl(input.value); });
</script>

<style scoped src="./devTool.css"></style>
