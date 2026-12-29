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
const dataItems = ref(0);

const description = computed(() => {
    const parts = [t('Marketplace.uninstall_body', { name: props.plugin.name })];
    if (projectSettings.value) parts.push(t('Marketplace.uninstall_projects', { n: projectSettings.value }, projectSettings.value));
    if (dataItems.value) parts.push(t('Marketplace.uninstall_data', { n: dataItems.value }, dataItems.value));
    return parts.join(' ');
});

onMounted(async () => {
    try {
        const res = await apiRequest('get', `/api/v2/plugins/${props.plugin.pluginId}`);
        const detail = res?.data?.data || {};
        projectSettings.value = props.plugin.projectToggle ? detail.projectSettings || 0 : 0;
        dataItems.value = detail.dataItems || 0;
    } catch {
        projectSettings.value = 0;
        dataItems.value = 0;
    }
});
</script>
