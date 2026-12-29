<template>
    <div class="imt-field">
        <span v-if="label" class="imt-label">{{ label }}</span>
        <div class="imt-seg" role="radiogroup" :aria-label="label">
            <button
                v-for="option in options"
                :key="option.value"
                type="button"
                role="radio"
                :aria-checked="modelValue === option.value"
                :class="{ 'is-on': modelValue === option.value }"
                :data-test="test ? `${test}-${option.value}` : undefined"
                @click="$emit('update:modelValue', option.value)"
            >{{ option.label }}</button>
        </div>
    </div>
</template>

<script setup>
defineProps({
    modelValue: { type: [String, Number, Boolean], default: '' },
    options: { type: Array, required: true },
    label: { type: String, default: '' },
    test: { type: String, default: '' },
});
defineEmits(['update:modelValue']);
</script>
