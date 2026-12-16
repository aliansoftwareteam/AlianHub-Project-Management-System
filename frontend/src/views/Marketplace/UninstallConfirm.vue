<template>
    <ConfirmDelete
        :title="$t('Marketplace.uninstall_title', { name: plugin.name })"
        :description="description"
        :confirm-label="$t('Marketplace.uninstall')"
        :busy="busy"
        @confirm="$emit('confirm')"
        @cancel="$emit('cancel')"
    />
</template>

<script setup>
import { computed, ref, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiRequest } from '@/services';
import ConfirmDelete from '@/components/atom/ConfirmDelete/ConfirmDelete.vue';

const props = defineProps({
    plugin: { type: Object, required: true },
    busy: { type: Boolean, default: false },
});
defineEmits(['confirm', 'cancel']);

const { t } = useI18n();
const projectSettings = ref(0);

const description = computed(() => {
    const base = t('Marketplace.uninstall_body', { name: props.plugin.name });
    if (!projectSettings.value) return base;
    return `${base} ${t('Marketplace.uninstall_projects', { n: projectSettings.value }, projectSettings.value)}`;
});

onMounted(async () => {
    if (!props.plugin.projectToggle) return;
    try {
        const res = await apiRequest('get', `/api/v2/plugins/${props.plugin.pluginId}`);
        projectSettings.value = res?.data?.data?.projectSettings || 0;
    } catch {
        projectSettings.value = 0;
    }
});
</script>
