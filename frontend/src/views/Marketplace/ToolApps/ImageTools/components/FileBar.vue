<template>
    <div class="imt-filebar" data-test="image-filebar">
        <span class="imt-filebar__name">{{ file?.name }}</span>
        <span class="imt-filebar__meta">
            <template v-if="width">{{ $t('ImageTools.dimensions', { width, height }) }} · </template>{{ formatBytes(file?.size) }}
        </span>
        <button type="button" class="ah-btn ah-btn--secondary ah-btn--sm" data-test="image-change" @click="$emit('clear')">{{ $t('ImageTools.change_image') }}</button>
    </div>
</template>

<script setup>
import { formatBytes } from '../../shared';

defineProps({
    file: { type: Object, default: null },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
});
defineEmits(['clear']);
</script>
