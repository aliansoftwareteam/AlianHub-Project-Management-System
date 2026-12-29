<template>
    <label class="imt-field">
        <span class="imt-label">{{ $t('ImageTools.format') }}</span>
        <select :value="modelValue" class="ah-input" data-test="image-format" @change="$emit('update:modelValue', $event.target.value)">
            <option v-if="keepOption" value="">{{ $t('ImageTools.format_keep') }}</option>
            <option v-for="format in shown" :key="format.mime" :value="format.mime" :disabled="!format.supported">
                {{ format.supported ? format.label : $t('ImageTools.format_not_here', { format: format.label }) }}
            </option>
        </select>
    </label>
</template>

<script setup>
import { ref, computed } from 'vue';
import { encodableFormats } from '../lib/canvas';
import { FORMATS } from '../lib/formats';

const props = defineProps({
    modelValue: { type: String, default: '' },
    lossyOnly: { type: Boolean, default: false },
    keepOption: { type: Boolean, default: false },
});
defineEmits(['update:modelValue']);

const formats = ref(FORMATS.map((format) => ({ ...format, supported: format.mime !== 'image/avif' })));
encodableFormats().then((list) => { formats.value = list; });

const shown = computed(() => formats.value.filter((format) => !props.lossyOnly || format.lossy));
</script>
