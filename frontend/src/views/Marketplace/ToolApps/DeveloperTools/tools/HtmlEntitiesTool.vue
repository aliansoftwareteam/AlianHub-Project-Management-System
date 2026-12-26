<template>
    <div class="dvt">
        <label class="dvt-field">
            {{ $t('ToolApps.input') }}
            <textarea v-model="input" class="ah-input dvt-area" rows="8" spellcheck="false" data-test="dev-entities-input"></textarea>
        </label>
        <div class="dvt-row">
            <label class="dvt-check"><input v-model="nonAscii" type="checkbox" class="ah-check" />{{ $t('DevTools.entities_non_ascii') }}</label>
            <button type="button" class="ah-btn ah-btn--primary ah-btn--sm" data-test="dev-entities-encode" @click="output = encodeEntities(input, { nonAscii })">{{ $t('DevTools.encode') }}</button>
            <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="dev-entities-decode" @click="output = decodeEntities(input)">{{ $t('DevTools.decode') }}</button>
        </div>
        <OutputBox :value="output" :label="$t('ToolApps.output')" :rows="8" />
    </div>
</template>

<script setup>
import { ref } from 'vue';
import { OutputBox } from '../../shared';
import { encodeEntities, decodeEntities } from '../lib/entities';

const input = ref('');
const nonAscii = ref(false);
const output = ref('');
</script>

<style scoped src="./devTool.css"></style>
