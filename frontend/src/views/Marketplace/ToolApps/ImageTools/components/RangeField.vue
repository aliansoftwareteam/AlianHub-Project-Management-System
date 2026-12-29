<template>
    <label class="imt-field">
        <span class="imt-label">{{ label }}</span>
        <span class="imt-range">
            <input type="range" :value="modelValue" :min="min" :max="max" :step="step" :data-test="test" @input="$emit('update:modelValue', Number($event.target.value))" />
            <span class="imt-value">{{ modelValue }}{{ suffix }}</span>
        </span>
    </label>
</template>

<script setup>
defineProps({
    modelValue: { type: Number, default: 0 },
    label: { type: String, required: true },
    min: { type: Number, default: 0 },
    max: { type: Number, default: 100 },
    step: { type: Number, default: 1 },
    suffix: { type: String, default: '' },
    test: { type: String, default: undefined },
});
defineEmits(['update:modelValue']);
</script>
