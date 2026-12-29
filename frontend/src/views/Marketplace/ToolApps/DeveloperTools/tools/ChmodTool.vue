<template>
    <div class="dvt">
        <table class="dvt-table" data-test="dev-chmod-grid">
            <thead>
                <tr>
                    <th></th>
                    <th v-for="right in RIGHTS" :key="right.key">{{ $t(`DevTools.chmod_${right.key}`) }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="who in WHO" :key="who">
                    <th>{{ $t(`DevTools.chmod_${who}`) }}</th>
                    <td v-for="right in RIGHTS" :key="right.key">
                        <input v-model="mode[who][right.key]" type="checkbox" class="ah-check" :aria-label="`${$t(`DevTools.chmod_${who}`)} ${$t(`DevTools.chmod_${right.key}`)}`" :data-test="`dev-chmod-${who}-${right.key}`" />
                    </td>
                </tr>
            </tbody>
        </table>
        <div class="dvt-row">
            <label v-for="special in SPECIAL" :key="special.key" class="dvt-check">
                <input v-model="mode[special.key]" type="checkbox" class="ah-check" />{{ $t(`DevTools.chmod_${special.key}`) }}
            </label>
        </div>
        <div class="dvt-row">
            <label class="dvt-field">
                {{ $t('DevTools.chmod_octal') }}
                <input :value="octal" type="text" class="ah-input dvt-mono dvt-num" maxlength="4" spellcheck="false" data-test="dev-chmod-octal" @input="setOctal($event.target.value)" />
            </label>
            <label class="dvt-field">
                {{ $t('DevTools.chmod_symbolic') }}
                <input :value="symbolic" type="text" class="ah-input dvt-mono" maxlength="10" spellcheck="false" data-test="dev-chmod-symbolic" @input="setSymbolic($event.target.value)" />
            </label>
        </div>
        <p v-if="error" class="dvt-error" role="alert" data-test="dev-error">{{ error }}</p>
        <OutputBox :value="`chmod ${octal}`" :label="$t('DevTools.chmod_command')" :rows="1" />
    </div>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { OutputBox } from '../../shared';
import { WHO, RIGHTS, SPECIAL, fromOctal, toOctal, toSymbolic, fromSymbolic } from '../lib/chmod';
import { errorText } from '../lib/shared';

const { t } = useI18n();
const mode = reactive(fromOctal('644'));
const error = ref('');

const octal = computed(() => toOctal(mode));
const symbolic = computed(() => toSymbolic(mode));

function apply(parse, value) {
    try {
        const next = parse(value);
        WHO.forEach((who) => Object.assign(mode[who], next[who]));
        SPECIAL.forEach((special) => { mode[special.key] = next[special.key]; });
        error.value = '';
    } catch (e) {
        error.value = errorText(t, e);
    }
}

const setOctal = (value) => apply(fromOctal, value);
const setSymbolic = (value) => apply(fromSymbolic, value);
</script>

<style scoped src="./devTool.css"></style>
