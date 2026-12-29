<template>
    <label class="imt-field">
        <span class="imt-label">{{ label }}</span>
        <span class="imt-row">
            <input type="color" class="imt-colour" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />
            <span class="imt-value">{{ modelValue }}</span>
        </span>
    </label>
</template>

<script setup>
defineProps({
    modelValue: { type: String, required: true },
    label: { type: String, required: true },
});
defineEmits(['update:modelValue']);
</script>
