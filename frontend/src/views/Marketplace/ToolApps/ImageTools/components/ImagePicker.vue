<template>
    <div class="imt-picker">
        <FileDropZone
            :accept="IMAGE_ACCEPT"
            :multiple="multiple"
            icon="🖼️"
            :label="label || $t(multiple ? 'ImageTools.drop_images' : 'ImageTools.drop_image')"
            :hint="$t('ImageTools.drop_hint')"
            @files="(files) => $emit('files', files)"
        />
        <p v-if="loading" class="imt-note" role="status">{{ $t('ToolApps.processing') }}</p>
        <p v-if="error" class="imt-error" role="alert" data-test="image-error">{{ errorText(t, error) }}</p>
    </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n';
import { FileDropZone } from '../../shared';
import { IMAGE_ACCEPT } from '../lib/formats';
import { errorText } from '../lib/useImage';

defineProps({
    multiple: { type: Boolean, default: false },
    label: { type: String, default: '' },
    error: { type: Object, default: null },
    loading: { type: Boolean, default: false },
});
defineEmits(['files']);

const { t } = useI18n();
</script>
